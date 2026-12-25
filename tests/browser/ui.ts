import {expect} from '@playwright/test';
import type {Page,Locator} from '@playwright/test';
export async function addShape(scope:Page|Locator,name:string,touch=false){
 const trigger=scope.getByRole('button',{name:'Shapes',exact:true});if(touch)await trigger.tap();else await trigger.click();
 const library=scope.getByRole('dialog',{name:'Shape library',exact:true});
 await library.getByLabel('Search shapes',{exact:true}).fill(name);
 const card=library.getByRole('button',{name:`Add ${name}`,exact:true});if(touch)await card.tap();else await card.click();
 // The library closes once the shape is built; a threaded screw takes a while on a loaded machine.
 await expect(library).toBeHidden({timeout:60_000});
}
export async function clickTool(scope:Page|Locator,name:string){
 if(['STL','3MF'].includes(name)){await scope.getByLabel('File menu',{exact:true}).click();await scope.getByRole('button',{name:'Export…',exact:true}).click();const dialog=scope.getByRole('dialog',{name:'Export model',exact:true});await dialog.getByLabel('Export format',{exact:true}).selectOption(name.toLowerCase());await dialog.getByRole('button',{name:'Export',exact:true}).click();return;}
 const menu=['New','Open','Save project','STL','3MF'].includes(name)?'File':['Union','Subtract','Intersect'].includes(name)?'Combine':['Delete','Duplicate'].includes(name)?'Edit':undefined;
 if(menu){const details=scope.getByLabel(`${menu} menu`,{exact:true});await details.click();}
 await (menu?scope.getByLabel(`${menu} menu`,{exact:true}).locator('..'):scope).getByRole('button',{name,exact:true}).click();
}
/** A toolbar button, wherever the width left it: narrow windows keep some of them in the More tools menu. */
export async function toolbarButton(page:Page,name:string,more='More tools'){
 const button=page.getByRole('button',{name,exact:true});if(!await button.isVisible())await page.getByLabel(more,{exact:true}).click();await button.click();
}
export async function restoreIteration(page:Page,serial:number){
 const select=page.getByLabel('Model iteration',{exact:true});const option=select.locator('option').filter({hasText:new RegExp(`^#${serial} ·`)});
 await expect(option).toHaveCount(1);await select.selectOption((await option.getAttribute('value'))!);
 await expect(select.locator('option:checked')).toContainText('Restored iteration');
 await expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready');
}
/** The whole text of a code dialog. The visible editor draws only the lines in view; the hidden text field holds all of them. */
export const codeText=(panel:Locator)=>panel.locator('textarea.code-source-text');
/** Replaces the text once the editor has taken over from the plain field it loads behind. */
export async function fillCode(panel:Locator,text:string,label='CAD code source'){await expect(panel.locator('.cm-editor')).toBeVisible();await panel.getByLabel(label,{exact:true}).fill(text);}
/** Shows what an imported or written OpenSCAD or JSCAD text becomes. */
export async function asCadScript(panel:Locator){await panel.getByLabel('Language',{exact:true}).selectOption('cadcode');await expect(panel.getByLabel('Language',{exact:true})).toHaveValue('cadcode');}
export async function exportCode(panel:Locator,language:'CAD Script'|'OpenSCAD'|'JSCAD'|'kernelCAD'){
 await panel.getByRole('button',{name:'Export source…',exact:true}).click();await panel.getByRole('menuitem',{name:new RegExp(`^${language} `)}).click();
}

/** The working copy in localStorage is written in the timer after an edit; a later timer of the page comes after it. */
export const saved=(page:Page)=>page.evaluate(()=>new Promise<void>(done=>setTimeout(done,100)));
