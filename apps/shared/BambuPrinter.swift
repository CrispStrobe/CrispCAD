// SPDX-License-Identifier: BSD-3-Clause
// Talks to a Bambu Lab printer in the local network: implicit FTPS (990) for the file, MQTT 3.1.1 over TLS (8883) for
// starting it. Used by the Mac app and the iPad app. Secure Transport, not Network.framework, because an FTPS server may
// ask that the data connection resumes the TLS session of the control connection, and only SSLSetPeerID can say so.
import Foundation
import Security

struct BambuPrinterError: LocalizedError {
    let message: String
    var errorDescription: String? { message }
}

/// What happened to a sent file. `started` is true only when the printer itself reported the print.
struct BambuPrintResult {
    let filename: String
    let started: Bool
    let note: String
}

struct BambuPrinter {
    let host: String
    let accessCode: String
    var ftpPort: UInt16 = 990
    var mqttPort: UInt16 = 8883
    var confirmSeconds: TimeInterval = 20

    static func fileName(_ raw: String) -> String {
        let base = URL(fileURLWithPath: raw).lastPathComponent
            .replacingOccurrences(of: "[^A-Za-z0-9._-]", with: "-", options: .regularExpression)
            .trimmingCharacters(in: CharacterSet(charactersIn: "."))
        let name = base.isEmpty ? "design" : base
        return [".gcode", ".gcode.3mf"].contains { name.lowercased().hasSuffix($0) } ? name : name + ".gcode"
    }

    static func check(host: String, accessCode: String, serial: String) throws {
        guard !host.isEmpty, host.range(of: "^[A-Za-z0-9.:-]+$", options: .regularExpression) != nil else { throw BambuPrinterError(message: "Invalid printer host") }
        // Both go into FTP and MQTT messages, so nothing that could end a line or a topic.
        guard accessCode.range(of: "^[A-Za-z0-9]{1,64}$", options: .regularExpression) != nil else { throw BambuPrinterError(message: "Invalid LAN access code") }
        guard serial.isEmpty || serial.range(of: "^[A-Za-z0-9]{1,64}$", options: .regularExpression) != nil else { throw BambuPrinterError(message: "Invalid printer serial number") }
    }

    /// The serial number the printer names in its own certificate; empty when it names none. Needs no access code. Blocks.
    static func serial(host: String, port: UInt16 = 8883) throws -> String {
        try check(host: host, accessCode: "0", serial: "")
        let socket = try TlsSocket(host: host, port: port, session: "serial")
        defer { socket.close() }
        let name = socket.certificateName
        return name.range(of: "^[A-Za-z0-9]{10,64}$", options: .regularExpression) != nil ? name : ""
    }

    /// Blocks: call it off the main thread.
    func send(_ bytes: Data, name: String, serial: String, start: Bool) throws -> BambuPrintResult {
        try Self.check(host: host, accessCode: accessCode, serial: serial)
        let file = Self.fileName(name)
        guard start else { try upload(bytes, as: file); return BambuPrintResult(filename: file, started: false, note: "") }
        guard !serial.isEmpty else { throw BambuPrinterError(message: "Enter the printer serial number to start the print") }
        let mqtt = try BambuMqtt(printer: self, serial: serial)
        defer { mqtt.close() }
        // A printer at work is left alone: neither its file nor its job is touched.
        if let state = try mqtt.state(within: 8), BambuMqtt.busy.contains(state) { throw BambuPrinterError(message: "The printer is busy") }
        try upload(bytes, as: file)
        let note = try mqtt.start(file: file, within: confirmSeconds)
        return BambuPrintResult(filename: file, started: note.isEmpty, note: note)
    }

    func upload(_ bytes: Data, as file: String) throws {
        let control = try TlsSocket(host: host, port: ftpPort, session: "ftp")
        defer { control.close() }
        var pending = Data()
        func reply() throws -> (code: Int, text: String) {
            var first: String?
            while true {
                while let end = pending.firstIndex(of: 0x0A) {
                    let line = String(decoding: pending[pending.startIndex..<end], as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
                    pending = Data(pending[pending.index(after: end)...])
                    guard line.count >= 3, let code = Int(line.prefix(3)) else { continue }
                    // "230-…" opens an answer of several lines that "230 …" closes.
                    if line.dropFirst(3).first == "-" { first = first ?? String(line.prefix(3)); continue }
                    if let first, !line.hasPrefix(first) { continue }
                    return (code, line)
                }
                guard pending.count < 65536 else { throw BambuPrinterError(message: "The printer sent an unreadable answer") }
                pending.append(try control.read(timeout: 20))
            }
        }
        func ask(_ command: String, _ accepted: [Int], _ failure: String) throws -> String {
            try control.write(Data((command + "\r\n").utf8))
            let answer = try reply()
            guard accepted.contains(answer.code) else { throw BambuPrinterError(message: "\(failure) (\(answer.text))") }
            return answer.text
        }
        guard try reply().code == 220 else { throw BambuPrinterError(message: "The printer refused the connection") }
        let refused = "The printer did not accept the access code"
        try control.write(Data("USER bblp\r\n".utf8))
        let user = try reply()
        if user.code == 331 { _ = try ask("PASS \(accessCode)", [230], refused) }
        else if user.code != 230 { throw BambuPrinterError(message: refused) }
        _ = try ask("PBSZ 0", [200], "The printer does not encrypt transfers")
        _ = try ask("PROT P", [200], "The printer does not encrypt transfers")
        _ = try ask("TYPE I", [200], "The upload failed")
        let passive = try ask("PASV", [227], "The upload failed")
        guard let open = passive.lastIndex(of: "("), let shut = passive.lastIndex(of: ")"), open < shut else { throw BambuPrinterError(message: "The upload failed") }
        let numbers = passive[passive.index(after: open)..<shut].split(separator: ",").compactMap { UInt16($0.trimmingCharacters(in: .whitespaces)) }
        guard numbers.count == 6, numbers.allSatisfy({ $0 < 256 }) else { throw BambuPrinterError(message: "The upload failed") }
        // The address in the answer is ignored: the file goes to the printer that was asked, nowhere else.
        let data = try TlsSocket(host: host, port: numbers[4] * 256 + numbers[5], session: "ftp", handshake: false)
        defer { data.close() }
        try control.write(Data("STOR \(file)\r\n".utf8))
        let begun = try reply()
        guard begun.code == 150 || begun.code == 125 else { throw BambuPrinterError(message: "The upload failed (\(begun.text))") }
        try data.shakeHands()
        try data.write(bytes)
        data.close()
        let end = try reply()
        guard end.code == 226 || end.code == 250 else { throw BambuPrinterError(message: "The upload failed (\(end.text))") }
        // A full card can end a transfer early without an error; the size says whether all of it arrived.
        try control.write(Data("SIZE \(file)\r\n".utf8))
        let size = try reply()
        if size.code == 213, let stored = Int(size.text.dropFirst(4).trimmingCharacters(in: .whitespaces)), stored != bytes.count {
            throw BambuPrinterError(message: "Only a part of the file arrived on the printer")
        }
        try? control.write(Data("QUIT\r\n".utf8))
    }
}

/// The printer's own message channel.
final class BambuMqtt {
    static let busy: Set<String> = ["RUNNING", "PREPARE", "PAUSE", "SLICING"]
    private let socket: TlsSocket
    private let serial: String
    private var pending = Data()

    init(printer: BambuPrinter, serial: String) throws {
        self.serial = serial
        socket = try TlsSocket(host: printer.host, port: printer.mqttPort, session: "mqtt")
        var body = Self.string("MQTT")
        body.append(contentsOf: [0x04, 0xC2, 0x00, 0x3C]) // version 3.1.1; user, password, clean session; 60 s
        body.append(Self.string("crispcad-\(UInt32.random(in: 1...UInt32.max))"))
        body.append(Self.string("bblp"))
        body.append(Self.string(printer.accessCode))
        do {
            try socket.write(Self.packet(0x10, body))
            guard let answer = try next(until: Date().addingTimeInterval(10)), answer.type == 0x20, answer.body.count == 2, answer.body.last == 0 else {
                throw BambuPrinterError(message: "The printer did not accept the access code")
            }
            var topic = Data([0x00, 0x01]); topic.append(Self.string("device/\(serial)/report")); topic.append(0)
            try socket.write(Self.packet(0x82, topic))
        } catch { socket.close(); throw error }
    }

    func close() { try? socket.write(Data([0xE0, 0x00])); socket.close() }

    private func publish(_ message: [String: Any]) throws {
        var body = Self.string("device/\(serial)/request")
        body.append(try JSONSerialization.data(withJSONObject: message))
        try socket.write(Self.packet(0x30, body))
    }

    private func report(until end: Date) throws -> [String: Any]? {
        while let message = try next(until: end) {
            guard message.type & 0xF0 == 0x30, message.body.count > 2 else { continue }
            let topic = Int(message.body[0]) << 8 | Int(message.body[1])
            let start = 2 + topic + (message.type & 0x06 == 0 ? 0 : 2)
            guard message.body.count > start, let json = try? JSONSerialization.jsonObject(with: message.body.subdata(in: start..<message.body.count)) as? [String: Any],
                  let print = json["print"] as? [String: Any] else { continue }
            return print
        }
        return nil
    }

    /// What the printer is doing now; nil when it does not say.
    func state(within seconds: TimeInterval) throws -> String? {
        try publish(["pushing": ["sequence_id": "1", "command": "pushall", "version": 1, "push_target": 1] as [String: Any]])
        let end = Date().addingTimeInterval(seconds)
        while let print = try report(until: end) { if let state = print["gcode_state"] as? String { return state.uppercased() } }
        return nil
    }

    /// Empty when the printer reported that it prints; otherwise the reason it does not, as far as it says.
    func start(file: String, within seconds: TimeInterval) throws -> String {
        // A package names the plate in it. No AMS: the G-code has one filament. The level of the bed is measured; the G-code asks for that flag.
        let packed = file.lowercased().hasSuffix(".3mf"), command = packed ? "project_file" : "gcode_file"
        try publish(["print": packed
            ? ["sequence_id": "2", "command": command, "param": "Metadata/plate_1.gcode", "url": "file:///sdcard/\(file)", "subtask_name": String(file.dropLast(".gcode.3mf".count)),
               "project_id": "0", "profile_id": "0", "task_id": "0", "subtask_id": "0",
               "use_ams": false, "timelapse": false, "bed_leveling": true, "flow_cali": false, "vibration_cali": false, "layer_inspect": false] as [String: Any]
            : ["sequence_id": "2", "command": command, "param": "/\(file)"]])
        let end = Date().addingTimeInterval(seconds)
        while let print = try report(until: end) {
            if let state = (print["gcode_state"] as? String)?.uppercased(), state == "RUNNING" || state == "PREPARE" { return "" }
            if print["command"] as? String == command, let result = print["result"] as? String, result.lowercased() != "success" {
                return (print["reason"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? result
            }
        }
        return "unconfirmed"
    }

    private func next(until end: Date) throws -> (type: UInt8, body: Data)? {
        while true {
            if pending.count >= 2 {
                var length = 0, shift = 0, at = 1, whole = false
                while at < pending.count, at <= 4 {
                    let byte = pending[at]; length |= Int(byte & 0x7F) << shift; shift += 7; at += 1
                    if byte & 0x80 == 0 { whole = true; break }
                }
                guard whole || at <= 4, length <= 4 * 1024 * 1024 else { throw BambuPrinterError(message: "The printer sent an unreadable answer") }
                if whole, pending.count >= at + length {
                    let packet = (pending[0], pending.subdata(in: at..<at + length))
                    pending = pending.subdata(in: at + length..<pending.count)
                    return packet
                }
            }
            let left = end.timeIntervalSinceNow
            guard left > 0 else { return nil }
            do { pending.append(try socket.read(timeout: left)) } catch TlsSocket.Failure.timeout { return nil }
        }
    }

    private static func string(_ text: String) -> Data {
        let utf8 = Data(text.utf8)
        return Data([UInt8(utf8.count >> 8 & 0xFF), UInt8(utf8.count & 0xFF)]) + utf8
    }
    private static func packet(_ header: UInt8, _ body: Data) -> Data {
        var length = body.count, out = Data([header])
        repeat { let low = UInt8(length % 128); length /= 128; out.append(length > 0 ? low | 0x80 : low) } while length > 0
        return out + body
    }
}

/// A blocking TLS connection. Printers use a certificate of their own that no authority signed, so it is not checked;
/// the access code is what protects the printer, as in Bambu Lab's own programs in LAN mode.
final class TlsSocket {
    enum Failure: Error { case timeout }
    private let file: Int32
    private let context: SSLContext
    private let host: String
    private var open = true

    init(host: String, port: UInt16, session: String, handshake: Bool = true) throws {
        self.host = host
        file = try Self.connect(host, port)
        guard let made = SSLCreateContext(nil, .clientSide, .streamType) else { Darwin.close(file); throw BambuPrinterError(message: "No secure connection to the printer") }
        context = made
        SSLSetIOFuncs(context, tlsRead, tlsWrite)
        SSLSetConnection(context, UnsafeRawPointer(bitPattern: Int(file) + 1))
        SSLSetProtocolVersionMin(context, .tlsProtocol12)
        SSLSetSessionOption(context, .breakOnServerAuth, true)
        let peer = "\(host)/\(session)"
        SSLSetPeerID(context, peer, peer.utf8.count)
        if handshake { do { try shakeHands() } catch { close(); throw error } }
    }
    deinit { close() }

    /// The common name in the certificate of the other side.
    var certificateName: String {
        var trust: SecTrust?
        guard SSLCopyPeerTrust(context, &trust) == errSecSuccess, let trust, let chain = SecTrustCopyCertificateChain(trust) as? [SecCertificate], let own = chain.first else { return "" }
        var name: CFString?
        return SecCertificateCopyCommonName(own, &name) == errSecSuccess ? (name as String?) ?? "" : ""
    }

    func shakeHands() throws {
        let end = Date().addingTimeInterval(20)
        while true {
            let status = SSLHandshake(context)
            if status == errSecSuccess { return }
            if status == errSSLPeerAuthCompleted { continue }
            guard status == errSSLWouldBlock else { throw BambuPrinterError(message: "No secure connection to the printer") }
            guard wait(POLLIN, end.timeIntervalSinceNow) else { throw BambuPrinterError(message: "The printer does not answer") }
        }
    }

    func write(_ bytes: Data) throws {
        var sent = 0
        while sent < bytes.count {
            let end = min(bytes.count, sent + 65536)
            var done = 0
            let status = bytes.subdata(in: sent..<end).withUnsafeBytes { SSLWrite(context, $0.baseAddress, $0.count, &done) }
            sent += done
            if status == errSSLWouldBlock {
                // What Secure Transport took but could not pass on yet goes out with an empty write.
                while true {
                    guard wait(POLLOUT, 30) else { throw BambuPrinterError(message: "The printer does not answer") }
                    var none = 0
                    let flushed = SSLWrite(context, nil, 0, &none)
                    if flushed == errSecSuccess { break }
                    guard flushed == errSSLWouldBlock else { throw BambuPrinterError(message: "The connection to the printer broke") }
                }
            } else if status != errSecSuccess { throw BambuPrinterError(message: "The connection to the printer broke") }
        }
    }

    func read(timeout: TimeInterval) throws -> Data {
        let end = Date().addingTimeInterval(timeout)
        var buffer = [UInt8](repeating: 0, count: 16384)
        while true {
            var got = 0
            let status = SSLRead(context, &buffer, buffer.count, &got)
            if got > 0 { return Data(buffer[0..<got]) }
            guard status == errSSLWouldBlock || status == errSecSuccess else { throw BambuPrinterError(message: "The connection to the printer broke") }
            guard wait(POLLIN, end.timeIntervalSinceNow) else { throw Failure.timeout }
        }
    }

    func close() {
        guard open else { return }
        open = false
        SSLClose(context)
        Darwin.close(file)
    }

    private func wait(_ events: Int32, _ seconds: TimeInterval) -> Bool {
        guard seconds > 0 else { return false }
        var item = pollfd(fd: file, events: Int16(events), revents: 0)
        return poll(&item, 1, Int32(min(seconds, 600) * 1000) + 1) > 0
    }

    private static func connect(_ host: String, _ port: UInt16) throws -> Int32 {
        var hints = addrinfo(); hints.ai_socktype = SOCK_STREAM
        var list: UnsafeMutablePointer<addrinfo>?
        guard getaddrinfo(host, String(port), &hints, &list) == 0 else { throw BambuPrinterError(message: "No printer found at this address") }
        defer { freeaddrinfo(list) }
        var entry = list
        while let one = entry?.pointee {
            entry = one.ai_next
            let file = socket(one.ai_family, one.ai_socktype, one.ai_protocol)
            guard file >= 0 else { continue }
            var on: Int32 = 1
            setsockopt(file, SOL_SOCKET, SO_NOSIGPIPE, &on, socklen_t(MemoryLayout<Int32>.size))
            _ = fcntl(file, F_SETFL, fcntl(file, F_GETFL) | O_NONBLOCK)
            if Darwin.connect(file, one.ai_addr, one.ai_addrlen) == 0 { return file }
            if errno == EINPROGRESS {
                var item = pollfd(fd: file, events: Int16(POLLOUT), revents: 0)
                var problem: Int32 = 0, size = socklen_t(MemoryLayout<Int32>.size)
                if poll(&item, 1, 10_000) > 0, getsockopt(file, SOL_SOCKET, SO_ERROR, &problem, &size) == 0, problem == 0 { return file }
            }
            Darwin.close(file)
        }
        throw BambuPrinterError(message: "No printer found at this address")
    }
}

private func descriptor(_ connection: SSLConnectionRef) -> Int32 { Int32(Int(bitPattern: connection) - 1) }
private func tlsRead(_ connection: SSLConnectionRef, _ into: UnsafeMutableRawPointer, _ length: UnsafeMutablePointer<Int>) -> OSStatus {
    let wanted = length.pointee
    var got = 0
    while got < wanted {
        let count = Darwin.read(descriptor(connection), into + got, wanted - got)
        if count > 0 { got += count; continue }
        length.pointee = got
        if count == 0 { return errSSLClosedGraceful }
        if errno == EINTR { continue }
        return errno == EAGAIN ? errSSLWouldBlock : errSSLClosedAbort
    }
    return errSecSuccess
}
private func tlsWrite(_ connection: SSLConnectionRef, _ from: UnsafeRawPointer, _ length: UnsafeMutablePointer<Int>) -> OSStatus {
    let wanted = length.pointee
    var sent = 0
    while sent < wanted {
        let count = Darwin.write(descriptor(connection), from + sent, wanted - sent)
        if count > 0 { sent += count; continue }
        if count < 0, errno == EINTR { continue }
        length.pointee = sent
        return errno == EAGAIN ? errSSLWouldBlock : errSSLClosedAbort
    }
    return errSecSuccess
}
