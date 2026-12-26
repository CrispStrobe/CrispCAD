// SPDX-License-Identifier: BSD-3-Clause
// Diameters and axial lengths in mm. Bore tools have 1 mm of overtravel.
// The axis of each part is +Z and its bottom face is at zero unless noted.
export const hardware={
 'washer(od,id,h)': 'move([0,0,$h/2],subtract(cylinder($od/2,$h,48),cylinder($id/2,$h+2,48)))',
 'shaft(d,h)': 'move([0,0,$h/2],cylinder($d/2,$h,48))',
 'socketHead(d,length,head,height)': 'union(@shaft($d,$length),move([0,0,$length+$height/2],subtract(cylinder($head/2,$height,32),move([0,0,$height/2],cylinder($d*0.49,$height,6)))))',
 'threadedScrew(d,pitch,length,head,height)': 'union(thread($d,$pitch,$length),move([0,0,$length],@shaft($head,$height)))',
 'hexNut(flats,id,h)': 'move([0,0,$h/2],subtract(cylinder($flats/sqrt(3),$h,6),cylinder($id/2,$h+2,32)))',
 'insert(od,id,h)': 'union(@washer($od,$id,$h),move([0,0,$h*0.2],@washer($od*1.08,$id,$h*0.2)),move([0,0,$h*0.65],@washer($od*1.08,$id,$h*0.2)))',
 'bearingOuter(od,id,h)': '@washer($od,($od*2+$id)/3,$h)',
 'bearingInner(od,id,h)': '@washer(($od+$id*2)/3,$id,$h)',
 'bearingBalls(od,id,h,count)': 'forRange(i,0,$count-1,1,rotate([0,0,i*360/$count],move([($od+$id)/4,0,$h/2],sphere(min(($od-$id)/12,$h/2)*0.97,16))))',
 'spur(m,z,h,bore,play)': 'subtract(extrudeProfile($h,spurGear2d($m,$z,20,$play)),move([0,0,$h/2],cylinder($bore/2,$h+2,32)))',
 'ring(m,z,h,rim,play)': 'subtract(@shaft($m*($z+2.5)+2*$rim,$h),move([0,0,-1],extrudeProfile($h+2,internalSpurGear2d($m,$z,20,$play))))',
 'pulley(od,bore,h,lip)': 'union(@washer($od,$bore,$h),@washer($od+2*$lip,$bore,$lip),move([0,0,$h-$lip],@washer($od+2*$lip,$bore,$lip)))',
 'hingeLeaf(od,bore,h,w,t)': 'subtract(union(@shaft($od,$h),move([$w/2,0,$h/2],box($w,$t,$h))),move([0,0,$h/2],cylinder($bore/2,$h+2,32)))',
 'coupler(od,d1,d2,h)': 'subtract(@shaft($od,$h),move([0,0,$h/4-0.5],cylinder($d1/2,$h/2+1,32)),move([0,0,3*$h/4+0.5],cylinder($d2/2,$h/2+1,32)),move([$od/4,0,$h/2],box($od/2,1,$h+2)))',
 'boltCircle(n,pcd,d,h)': 'forRange(i,0,$n-1,1,rotate([0,0,i*360/$n],move([$pcd/2,0,$h/2],cylinder($d/2,$h+2,24))))',
 'mountGrid(nx,ny,dx,dy,d,h)': 'forRange(i,0,$nx-1,1,forRange(j,0,$ny-1,1,move([(i-($nx-1)/2)*$dx,(j-($ny-1)/2)*$dy,$h/2],cylinder($d/2,$h+2,24))))',
};
