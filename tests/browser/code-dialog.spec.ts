// SPDX-License-Identifier: BSD-3-Clause
import {expect,test} from '@playwright/test';
import type {Page} from '@playwright/test';
import {toolbarButton,asCadScript,codeText,exportCode} from './ui.js';
const saved=(page:Page)=>page.evaluate(()=>JSON.parse(localStorage.getItem('brickwright-cad:standalone:v1')!));
async function openCode(page:Page){
 await page.goto('/');await expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready');
 await toolbarButton(page,'Code');
 const panel=page.getByRole('dialog',{name:'Code object',exact:true}),status=panel.getByRole('status',{name:'Code status'});
 await expect(panel.locator('.cm-editor')).toBeVisible();return {panel,status,source:panel.getByLabel('CAD code source',{exact:true})};
}
const paste=(source:ReturnType<Page['locator']>,text:string)=>source.evaluate((element,text)=>{const data=new DataTransfer();data.setData('text/plain',text);element.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));},text);

test('the code has most of the dialog, the editor loads on demand and every control has a name',async({page},info)=>{
 const chunks:string[]=[];page.on('request',request=>{if(/code-editor-cm/.test(request.url()))chunks.push(request.url());});
 await page.goto('/');await expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready');
 expect(await page.evaluate(()=>performance.getEntriesByType('resource').filter(entry=>/code-editor-cm/.test(entry.name)&&(entry as PerformanceResourceTiming).initiatorType!=='other').length)).toBe(0);
 const {panel}=await openCode(page),dialog=(await panel.boundingBox())!,code=(await panel.locator('.code-field').boundingBox())!,layout=(await panel.locator('.code-layout').boundingBox())!;
 if(info.project.use.hasTouch)expect(code.height/layout.height).toBeGreaterThan(.6);
 else{expect((await panel.locator('.code-source-pane').boundingBox())!.width/dialog.width).toBeGreaterThanOrEqual(2/3);expect(code.height/layout.height).toBeGreaterThan(.95);}
 for(const control of await panel.locator('button:visible,select:visible,input:visible').all()){
  const box=(await control.boundingBox())!,name=await control.evaluate(e=>e.getAttribute('aria-label')||e.textContent);
  expect(name).toBeTruthy();if(info.project.use.hasTouch){expect(box.height,name!).toBeGreaterThanOrEqual(44);expect(box.x+box.width).toBeLessThanOrEqual(dialog.x+dialog.width);}
 }
});
test('an example loads at once and one Undo brings the own text back',async({page})=>{
 const {panel,status,source}=await openCode(page),own='return box(11, 12, 13);';
 await source.fill(own);await panel.getByLabel('Code examples').selectOption('sphere');
 await expect(codeText(panel)).toHaveValue(/sphere/);await expect(status).toContainText('Preview ready');
 await panel.getByRole('button',{name:'Undo text change',exact:true}).click();await expect(codeText(panel)).toHaveValue(own);
 await panel.getByRole('button',{name:'Redo text change',exact:true}).click();await expect(codeText(panel)).toHaveValue(/sphere/);
});
test('a parameter shows its value, resets with one icon, and the preview follows',async({page})=>{
 const {panel}=await openCode(page),width=panel.getByLabel('Code parameter width',{exact:true}),measures=panel.locator('.code-measures'),reset=panel.getByRole('button',{name:'Use the script’s value for width'});
 await expect(width).toHaveValue('60');await expect(reset).toBeHidden();await expect(measures).not.toBeEmpty();const before=(await measures.textContent())!;
 await width.fill('80');await expect(measures).not.toHaveText(before);await reset.click();await expect(width).toHaveValue('60');await expect(measures).toHaveText(before);await expect(reset).toBeHidden();
});
test('an error names its line, marks it and goes away with the mistake',async({page})=>{
 const {panel,status,source}=await openCode(page);
 await source.fill('let a = box(1, 2, 3);\nreturn bax(1, 2, 3);');await expect(status).toContainText('Line 2');
 await expect(panel.locator('.cm-code-error-line')).toHaveText('return bax(1, 2, 3);');
 await source.fill('return box(1, 2, 3);');await expect(status).toContainText('Preview ready');await expect(panel.locator('.cm-code-error-line')).toHaveCount(0);
});
test('highlights, completes, comments and indents',async({page})=>{
 const {panel,source}=await openCode(page);
 await source.fill('return extrudeP');await source.press('Control+Space');const list=panel.getByRole('listbox',{name:'Code suggestions'});
 await expect(list.getByRole('option').first()).toContainText('extrudeProfile');await page.waitForTimeout(150);await source.press('Enter');await expect(codeText(panel)).toHaveValue(/extrudeProfile/);
 await source.fill('return box(1, 2, 3);');await source.press('ControlOrMeta+/');await expect(codeText(panel)).toHaveValue('// return box(1, 2, 3);');await source.press('ControlOrMeta+/');await expect(codeText(panel)).toHaveValue('return box(1, 2, 3);');
 const colours=await panel.locator('.cm-line span').evaluateAll(spans=>spans.map(span=>getComputedStyle(span).color));expect(new Set(colours).size).toBeGreaterThan(2);
});
test('switching the language converts and comes back unchanged; creating keeps CAD Script',async({page})=>{
 const {panel,status,source}=await openCode(page),language=panel.getByLabel('Language',{exact:true}),scad='width = 20; // wide\ncube([width, 10, 5]);';
 await language.selectOption('scad');await source.fill(scad);await expect(status).toContainText('Preview ready');await expect(panel.getByLabel('Code parameter width',{exact:true})).toHaveValue('20');
 await asCadScript(panel);await expect(codeText(panel)).toHaveValue(/box\(/);
 await language.selectOption('scad');await expect(codeText(panel)).toHaveValue(scad);
 await panel.getByRole('button',{name:'Create code object',exact:true}).click();await expect(panel).toBeHidden();
 await expect.poll(async()=>(await saved(page)).roots.length).toBe(1);const model=await saved(page);expect(model.nodes[model.roots[0]].program.source).toContain('box(');
});
test('pasting another language switches to it, and Undo returns text and language',async({page})=>{
 const {panel,status,source}=await openCode(page),language=panel.getByLabel('Language',{exact:true}),before=await codeText(panel).inputValue();
 await source.press('ControlOrMeta+a');await paste(source,'$fn = 48;\ndifference() {\n  cube([30, 20, 5], center = true);\n  cylinder(h = 20, d = 6, center = true);\n}\n');
 await expect(language).toHaveValue('scad');await expect(codeText(panel)).toHaveValue(/difference/);await expect(status).toContainText('Preview ready');
 while(await language.inputValue()!=='cadcode')await panel.getByRole('button',{name:'Undo text change',exact:true}).click();
 while(await codeText(panel).inputValue()!==before)await panel.getByRole('button',{name:'Undo text change',exact:true}).click();
});
test('kernelCAD is written in the same dialog and its bodies become objects',async({page})=>{
 const {panel,status,source}=await openCode(page);await panel.getByLabel('Language',{exact:true}).selectOption('kcad');await expect(status).toContainText('Preview ready');
 await source.fill("const plate = box(30, 20, 5);\nconst post = cylinder(10, 3).translate(15, 10, 5);\nreturn assembly('a').part('plate', plate).part('post', post).model();");
 await expect(panel.locator('.code-measures')).toContainText('2 parts');const download=page.waitForEvent('download');await exportCode(panel,'kernelCAD');expect((await download).suggestedFilename()).toMatch(/\.kcad\.ts$|\.kcad$|\.ts$/);
 await panel.getByRole('button',{name:'Create code object',exact:true}).click();await expect(panel).toBeHidden();await expect(page.getByTestId('object-name')).toHaveCount(2);
});
