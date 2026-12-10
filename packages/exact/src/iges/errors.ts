// SPDX-License-Identifier: BSD-3-Clause
// Clean-room IGES reader for CrispCAD (see read.ts and docs/IGES-IMPORT.md).

/** A refusal of the IGES reader: `invalid-input` for a file that is not readable IGES,
 * `unsupported` for readable IGES that cannot become closed exact solids. */
export class IgesError extends Error{
 readonly code:'invalid-input'|'unsupported';
 constructor(message:string,code:'invalid-input'|'unsupported'='invalid-input'){super(message);this.name='IgesError';this.code=code;}
}
