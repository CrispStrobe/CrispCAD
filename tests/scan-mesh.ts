/** Two tetrahedra that share only an edge: the mesh kernel builds them, an exact solid cannot have such an edge. */
export const touchingMesh=()=>({kind:'mesh' as const,positions:[0,0,0,10,0,0,0,10,0,0,0,10, 0,0,0,-10,0,0,0,-10,0,0,0,10],indices:[0,2,1,0,1,3,0,3,2,1,2,3, 4,6,5,4,5,7,4,7,6,5,6,7]});
