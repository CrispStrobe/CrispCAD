// SPDX-License-Identifier: BSD-3-Clause
import Capacitor
import Foundation

/// Sends sliced parts to a Bambu Lab printer in the same network (apps/shared/BambuPrinter.swift).
@objc(BambuPrinterPlugin)
final class BambuPrinterPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "BambuPrinterPlugin"
    let jsName = "BambuPrinter"
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "send", returnType: CAPPluginReturnPromise), CAPPluginMethod(name: "serial", returnType: CAPPluginReturnPromise)]

    @objc func serial(_ call: CAPPluginCall) {
        let host = call.getString("host")?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        DispatchQueue.global(qos: .userInitiated).async {
            do { call.resolve(["serial": try BambuPrinter.serial(host: host)]) } catch { call.reject(error.localizedDescription) }
        }
    }

    @objc func send(_ call: CAPPluginCall) {
        guard let host = call.getString("host")?.trimmingCharacters(in: .whitespacesAndNewlines),
              let accessCode = call.getString("accessCode")?.trimmingCharacters(in: .whitespacesAndNewlines),
              let name = call.getString("name"), let base64 = call.getString("data"),
              let bytes = Data(base64Encoded: base64), bytes.count <= 64 * 1024 * 1024 else { call.reject("The upload failed"); return }
        let serial = call.getString("serial")?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let start = call.getBool("startPrint") ?? false
        DispatchQueue.global(qos: .userInitiated).async {
            do {
                let done = try BambuPrinter(host: host, accessCode: accessCode).send(bytes, name: name, serial: serial, start: start)
                call.resolve(["filename": done.filename, "started": done.started, "note": done.note])
            } catch { call.reject(error.localizedDescription) }
        }
    }
}
