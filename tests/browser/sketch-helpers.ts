// SPDX-License-Identifier: BSD-3-Clause
// The dialog that takes a sketch as numbers (the arrow beside Sketch, Sketch by numbers). The Sketch button opens the sketcher in the view.
import type {Page} from '@playwright/test';
export async function openSketchDialog(page:Page){
 await page.locator('summary[aria-label="More sketch tools"]').click();
 await page.getByRole('button',{name:'Sketch by numbers',exact:true}).click();
}
