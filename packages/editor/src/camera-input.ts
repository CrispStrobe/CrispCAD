// SPDX-License-Identifier: BSD-3-Clause
import {cameraPointerIntent,cameraTrackpadWheel} from './vendor/camera-pointer.js';
export type NavigationPreset='tinkercad'|'fusion';
export interface CameraGestures {
 trackpadSlide:'pan'|'orbit'|'zoom';
 secondaryDrag:'pan'|'orbit';
}
export interface CameraWheel {deltaX:number;deltaY:number;deltaMode:number;ctrlKey:boolean;shiftKey:boolean;altKey:boolean;precise?:boolean}
export function cameraWheelAction(event:CameraWheel,preset:NavigationPreset,height:number,gestures?:CameraGestures,reversed=false){
 // Wheel deltas say how far content scrolls: the model follows the fingers when the drag is their opposite.
 const follow=reversed?1:-1;
 if(gestures){
  const action=cameraTrackpadWheel(event,gestures.trackpadSlide,height);
  if(!action)return undefined;
  return {kind:action.kind,dx:follow*action.dx,dy:follow*action.dy,factor:Math.exp(-action.dy*(event.ctrlKey?.01:.002))} as const;
 }
 const unit=event.deltaMode===1?16:event.deltaMode===2?height:1;
 const dx=Math.max(-1000,Math.min(1000,event.deltaX*unit)),dy=Math.max(-1000,Math.min(1000,event.deltaY*unit));
 if(!Number.isFinite(dx)||!Number.isFinite(dy))return undefined;
 const precise=event.precise??(event.deltaMode===0&&(dx!==0||Math.abs(dy)<50||!Number.isInteger(dy)));
 const kind=event.ctrlKey?'zoom':event.altKey?'orbit':preset==='fusion'&&precise?(event.shiftKey?'orbit':'pan'):event.shiftKey?'pan':'zoom';
 return {kind,dx:follow*dx,dy:follow*dy,factor:Math.exp(-dy*(event.ctrlKey?.01:.002))} as const;
}
export function cameraPointerAction(button:number,shift:boolean,alt:boolean,ctrl:boolean,space:boolean,preset:NavigationPreset,gestures?:CameraGestures){
 return cameraPointerIntent({button,shiftKey:shift,altKey:alt,ctrlKey:ctrl},preset,space,gestures?.secondaryDrag);
}
/** What a two-finger swipe does when it is not left to the camera preset. */
export type TrackpadSwipe='pan'|'orbit'|'zoom';
/** Two fingers that pinch or slide always turn a little as well: only a twist past this angle (degrees) turns the view. */
export const TWIST_START=8;
/** Follows the angle of two fingers. `turn` takes the angle since the fingers came down (degrees, clockwise positive) and gives
 * how far to turn the view since the last call. */
export function createTwist(){
 let last=0,active=false;
 return {
  start(){last=0;active=false;},
  turn(angle:number):number{
   if(!Number.isFinite(angle))return 0;
   if(!active){if(Math.abs(angle)<TWIST_START)return 0;active=true;last=Math.sign(angle)*TWIST_START;}
   const by=angle-last;last=angle;return by;
  },
  get active(){return active;},
 };
}
/** The angle from finger `a` to finger `b` on the screen in degrees, clockwise positive (y runs down), closest to `near`. */
export function fingerAngle(a:{x:number;y:number},b:{x:number;y:number},near=0):number{
 const angle=Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI;return angle+360*Math.round((near-angle)/360);
}
