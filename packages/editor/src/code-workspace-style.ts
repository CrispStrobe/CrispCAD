// SPDX-License-Identifier: BSD-3-Clause
/** The code dialog, the docked code workspace and the kernelCAD workspace. Syntax colours: One Dark and CodeMirror's
 * default light colours, as in BrickWright's Code tab. */
export const codeWorkspaceStyle=`
.code-dialog{--code-keyword:#c678dd;--code-function:#61afef;--code-number:#d19a66;--code-type:#e5c07b;--code-string:#98c379;--code-comment:#8b97a8;--code-operator:#56b6c2;--code-property:#e58a92;--code-line:#ffffff0d;--code-selection:#3d6ea566;--code-bracket:#ffffff24;--code-error:#e0565633}
:host([data-cad-color-mode=light]) .code-dialog{--code-keyword:#770088;--code-function:#0b4fc0;--code-number:#116644;--code-type:#855000;--code-string:#aa1111;--code-comment:#7a5a2e;--code-operator:#3d5166;--code-property:#256f91;--code-line:#dcebff80;--code-selection:#8fbcf066;--code-bracket:#075eb726;--code-error:#e0565626}
.code-dialog{box-sizing:border-box;width:min(1640px,calc(100vw - 32px));max-width:none;height:calc(100dvh - 32px);max-height:none;padding:0;overflow:hidden;background:var(--cad-panel);color:var(--cad-text);border:1px solid var(--cad-border);border-radius:12px}
.code-dialog[open]{display:flex;flex-direction:column}.code-dialog::backdrop{background:#0009}
.code-toolbar{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:8px 10px;border-bottom:1px solid var(--cad-border);flex:none}
.code-toolbar>.code-name{flex:0 1 190px;min-width:110px}.code-toolbar>select{flex:0 1 170px;min-width:100px;width:auto;margin:0}.code-toolbar>select.code-language{flex-basis:125px}
.code-toolbar>.code-name,.code-toolbar>select{height:32px;min-height:32px;margin:0;padding:0 8px;font-size:13px}
.code-tools{display:flex;align-items:center;gap:1px;padding-left:5px;border-left:1px solid var(--cad-border)}
.code-dialog button.icon-button.icon-button{width:32px;min-width:32px;height:32px;min-height:32px}.code-dialog button.icon-button.icon-button>.tool-icon{width:18px;height:18px}
.code-dialog button.icon-button.icon-button:not(:hover):not(.active){color:var(--cad-text)}.code-dialog button.icon-button.icon-button:hover:not(:disabled){color:var(--cad-accent);border-color:var(--cad-border)}
.code-dialog button.icon-button.active{background:var(--cad-selected);color:var(--cad-accent)}
.code-menu{position:relative}.code-menu-items{position:absolute;z-index:5;top:calc(100% + 4px);left:0;display:grid;min-width:190px;padding:4px;background:var(--cad-panel);border:1px solid var(--cad-border);border-radius:8px;box-shadow:0 8px 24px #0006}.code-menu-items[hidden]{display:none}
.code-menu-items button{min-height:34px;padding:4px 10px;text-align:left;font-size:13px;background:transparent;border-color:transparent}.code-menu-items button:hover,.code-menu-items button:focus-visible{background:var(--cad-hover)}
.code-layout{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1fr) clamp(250px,25%,340px)}
.code-source-pane{min-width:0;min-height:0;padding:8px}.code-field{height:100%;min-height:0}.code-field>.cm-editor{height:100%}
.code-source-text{display:block;box-sizing:border-box;width:100%;height:100%;margin:0;padding:8px 12px 8px 52px;resize:none;font:13px/1.6 ui-monospace,SFMono-Regular,Menlo,monospace;tab-size:2;white-space:pre;background:var(--cad-input);color:var(--cad-text);border:1px solid transparent;border-radius:8px}.code-source-text[hidden]{display:none}.code-source-text[aria-invalid=true]{border-color:var(--cad-danger)}
.code-preview-pane{display:flex;flex-direction:column;min-width:0;min-height:0;border-left:1px solid var(--cad-border)}
.code-details{flex:1;min-height:0;overflow:auto;padding:8px 10px}.code-details[hidden]{display:none}.code-details>button{width:100%;margin-top:8px;font-size:12px}
.code-solid{height:min(340px,34vh);background:var(--cad-preview);border-radius:8px;overflow:hidden;transition:opacity .15s}.code-solid[hidden]{display:none}.code-solid.stale{opacity:.45}.code-solid>*{display:block;width:100%;height:100%;object-fit:contain;touch-action:none;cursor:grab}
.code-measures{margin:4px 2px 8px;font-size:11px;color:var(--cad-muted)}.code-measures:empty{display:none}
.code-parameter{display:flex;align-items:center;min-height:32px}.code-parameter>label{flex:1;min-width:0;display:grid;grid-template-columns:minmax(0,1fr) minmax(64px,40%) 20px;align-items:center;gap:6px;margin:0;font-size:12px}
.code-parameter span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.code-parameter input{box-sizing:border-box;width:100%;height:26px;min-height:26px;margin:0;padding:0 6px;font-size:12px;text-align:right;font-variant-numeric:tabular-nums;appearance:textfield}.code-parameter input::-webkit-inner-spin-button{appearance:none}.code-parameter input[type=checkbox]{appearance:auto;width:18px;height:18px;min-height:0;justify-self:end}.code-parameter small{font-size:11px;color:var(--cad-muted)}
.code-parameter{padding-right:28px;position:relative}.code-dialog .code-parameter>button.icon-button.icon-button{position:absolute;right:0;width:26px;min-width:26px;height:26px;min-height:26px}.code-dialog .code-parameter>button.icon-button>.tool-icon{width:14px!important;height:14px!important}.code-parameter>button[hidden]{display:none!important}
.code-import-notices{margin-top:8px;font-size:12px;color:var(--cad-muted)}.code-import-notices summary{cursor:pointer}.code-import-notices ul{margin:4px 0;padding-inline-start:16px}
.code-reference{flex:1;min-height:0;overflow:auto;padding:8px 10px;font-size:12px}.code-reference pre{margin:0 0 6px;padding:8px;white-space:pre-wrap;font:11px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;background:var(--cad-input);border-radius:6px;user-select:text}.code-reference h3{margin:8px 0 2px;font-size:12px}
.code-reference button{display:block;width:100%;min-height:0;padding:3px 4px;text-align:left;font:11px/1.45 ui-monospace,SFMono-Regular,Menlo,monospace;overflow-wrap:anywhere;background:transparent;border-color:transparent;color:var(--cad-muted)}.code-reference button b{font-weight:600;color:var(--cad-text)}
.code-preview-pane>footer{flex:none;display:flex;flex-direction:column;gap:6px;padding:8px 10px;border-top:1px solid var(--cad-border)}
.code-status{margin:0;font-size:12px;overflow-wrap:anywhere;max-height:7.5em;overflow:auto;color:var(--cad-muted)}.code-status[data-kind=error]{color:var(--cad-danger);cursor:pointer}
.code-dialog .code-apply{width:100%;min-height:38px;font-weight:600}.code-offer{min-height:32px;padding:4px 8px;font-size:12px}.code-dialog button[hidden]{display:none}
@media(max-width:900px){
 .code-dialog:not(.code-workspace) .code-layout{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,2fr) minmax(0,1fr)}
 .code-dialog:not(.code-workspace) .code-preview-pane{border-left:0;border-top:1px solid var(--cad-border)}
}
@media(min-width:560px) and (max-width:900px){
 .code-dialog:not(.code-workspace) .code-details{display:grid;grid-template-columns:minmax(180px,38%) minmax(0,1fr);grid-template-rows:minmax(0,1fr) auto;column-gap:12px;align-content:start}
 .code-dialog:not(.code-workspace) .code-details[hidden]{display:none}.code-dialog:not(.code-workspace) .code-solid{grid-column:1;grid-row:1;height:auto;min-height:120px}.code-dialog:not(.code-workspace) .code-measures{grid-column:1;grid-row:2}
 .code-dialog:not(.code-workspace) .code-parameters{grid-column:2;grid-row:1/3;overflow:auto}.code-dialog:not(.code-workspace) .code-import-notices{grid-column:1/3}
 .code-dialog:not(.code-workspace) footer{flex-direction:row;align-items:center}.code-dialog:not(.code-workspace) .code-status{flex:1}.code-dialog:not(.code-workspace) .code-apply{width:auto;min-width:160px;margin-left:auto}
}
.editor:has(>.code-workspace[open]){grid-template-columns:minmax(0,1fr) minmax(320px,42%)}
.editor:has(>.code-workspace[open])>.design-bar,.editor:has(>.code-workspace[open])>.status,.editor:has(>.code-workspace[open])>.model-source-pane{grid-column:1/-1}
.editor:has(>.code-workspace[open])>.main{grid-row:2;grid-column:1}
.code-dialog.code-workspace[open]{position:static;grid-row:2;grid-column:2;width:auto;height:auto;align-self:stretch;min-height:0;margin:0;border:0;border-left:1px solid var(--cad-border);border-radius:0}
.code-workspace .code-layout{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1.7fr) minmax(0,1fr)}.code-workspace .code-preview-pane{border-left:0;border-top:1px solid var(--cad-border)}
.code-workspace .code-details{display:grid;grid-template-columns:minmax(110px,38%) minmax(0,1fr);grid-template-rows:minmax(0,1fr) auto;column-gap:10px}.code-workspace .code-details[hidden]{display:none}.code-workspace .code-solid{grid-column:1;grid-row:1;height:auto;min-height:90px}.code-workspace .code-measures{grid-column:1;grid-row:2}.code-workspace .code-parameters{grid-column:2;grid-row:1/3;overflow:auto}.code-workspace .code-import-notices{grid-column:1/3}
.code-workspace footer{flex-direction:row;flex-wrap:wrap;align-items:center}.code-workspace .code-status:not(.sr-only){flex-basis:100%}.code-workspace .code-apply{width:auto;min-width:120px;margin-left:auto}
@container(max-width:900px){.editor:has(>.code-workspace[open]){grid-template-columns:minmax(0,1fr)}.editor:has(>.code-workspace[open])>.main{visibility:hidden}.code-dialog.code-workspace[open]{grid-column:1;border-left:0}}
@media(pointer:coarse){
 .code-dialog button.icon-button.icon-button,.code-dialog .code-parameter>button.icon-button.icon-button{width:44px;min-width:44px;height:44px;min-height:44px}.code-toolbar>.code-name,.code-toolbar>select,.code-menu-items button,.code-reference button,.code-offer,.code-dialog .code-apply,.code-dialog footer button,.code-details>button{min-height:44px}
 .code-toolbar>.code-name,.code-toolbar>select{height:44px}.code-parameter{min-height:46px;padding-right:46px}.code-parameter input:not([type=checkbox]){height:44px;min-height:44px}.code-parameter input[type=checkbox]{width:28px;height:28px}.code-import-notices summary{min-height:44px;display:flex;align-items:center}
}
`;
