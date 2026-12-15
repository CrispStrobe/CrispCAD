// SPDX-License-Identifier: BSD-3-Clause
/** The newest document version this code reads and writes: the one place to raise it (with the type of
 * CadDocument.version). Readers of a project, its model source included, accept everything up to it. */
export const LATEST_DOCUMENT_VERSION=65;
export const isDocumentVersion=(value:unknown,oldest=1):boolean=>Number.isInteger(value)&&(value as number)>=oldest&&(value as number)<=LATEST_DOCUMENT_VERSION;
