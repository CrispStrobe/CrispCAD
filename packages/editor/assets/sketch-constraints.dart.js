(function dartProgram(){function copyProperties(a,b){var t=Object.keys(a)
for(var s=0;s<t.length;s++){var r=t[s]
b[r]=a[r]}}function mixinPropertiesHard(a,b){var t=Object.keys(a)
for(var s=0;s<t.length;s++){var r=t[s]
if(!b.hasOwnProperty(r)){b[r]=a[r]}}}function mixinPropertiesEasy(a,b){Object.assign(b,a)}var z=function(){var t=function(){}
t.prototype={p:{}}
var s=new t()
if(!(Object.getPrototypeOf(s)&&Object.getPrototypeOf(s).p===t.prototype.p))return false
try{if(typeof navigator!="undefined"&&typeof navigator.userAgent=="string"&&navigator.userAgent.indexOf("Chrome/")>=0)return true
if(typeof version=="function"&&version.length==0){var r=version()
if(/^\d+\.\d+\.\d+\.\d+$/.test(r))return true}}catch(q){}return false}()
function inherit(a,b){a.prototype.constructor=a
a.prototype["$i"+a.name]=a
if(b!=null){if(z){Object.setPrototypeOf(a.prototype,b.prototype)
return}var t=Object.create(b.prototype)
copyProperties(a.prototype,t)
a.prototype=t}}function inheritMany(a,b){for(var t=0;t<b.length;t++){inherit(b[t],a)}}function mixinEasy(a,b){mixinPropertiesEasy(b.prototype,a.prototype)
a.prototype.constructor=a}function mixinHard(a,b){mixinPropertiesHard(b.prototype,a.prototype)
a.prototype.constructor=a}function lazy(a,b,c,d){var t=a
a[b]=t
a[c]=function(){if(a[b]===t){a[b]=d()}a[c]=function(){return this[b]}
return a[b]}}function lazyFinal(a,b,c,d){var t=a
a[b]=t
a[c]=function(){if(a[b]===t){var s=d()
if(a[b]!==t){A.kC(b)}a[b]=s}var r=a[b]
a[c]=function(){return r}
return r}}function makeConstList(a,b){if(b!=null)A.b(a,b)
a.$flags=7
return a}function convertToFastObject(a){function t(){}t.prototype=a
new t()
return a}function convertAllToFastObject(a){for(var t=0;t<a.length;++t){convertToFastObject(a[t])}}var y=0
function instanceTearOffGetter(a,b){var t=null
return a?function(c){if(t===null)t=A.fU(b)
return new t(c,this)}:function(){if(t===null)t=A.fU(b)
return new t(this,null)}}function staticTearOffGetter(a){var t=null
return function(){if(t===null)t=A.fU(a).prototype
return t}}var x=0
function tearOffParameters(a,b,c,d,e,f,g,h,i,j){if(typeof h=="number"){h+=x}return{co:a,iS:b,iI:c,rC:d,dV:e,cs:f,fs:g,fT:h,aI:i||0,nDA:j}}function installStaticTearOff(a,b,c,d,e,f,g,h){var t=tearOffParameters(a,true,false,c,d,e,f,g,h,false)
var s=staticTearOffGetter(t)
a[b]=s}function installInstanceTearOff(a,b,c,d,e,f,g,h,i,j){c=!!c
var t=tearOffParameters(a,false,c,d,e,f,g,h,i,!!j)
var s=instanceTearOffGetter(c,t)
a[b]=s}function setOrUpdateInterceptorsByTag(a){var t=v.interceptorsByTag
if(!t){v.interceptorsByTag=a
return}copyProperties(a,t)}function setOrUpdateLeafTags(a){var t=v.leafTags
if(!t){v.leafTags=a
return}copyProperties(a,t)}function updateTypes(a){var t=v.types
var s=t.length
t.push.apply(t,a)
return s}function updateHolder(a,b){copyProperties(b,a)
return a}var hunkHelpers=function(){var t=function(a,b,c,d,e){return function(f,g,h,i){return installInstanceTearOff(f,g,a,b,c,d,[h],i,e,false)}},s=function(a,b,c,d){return function(e,f,g,h){return installStaticTearOff(e,f,a,b,c,[g],h,d)}}
return{inherit:inherit,inheritMany:inheritMany,mixin:mixinEasy,mixinHard:mixinHard,installStaticTearOff:installStaticTearOff,installInstanceTearOff:installInstanceTearOff,_instance_0u:t(0,0,null,["$0"],0),_instance_1u:t(0,1,null,["$1"],0),_instance_2u:t(0,2,null,["$2"],0),_instance_0i:t(1,0,null,["$0"],0),_instance_1i:t(1,1,null,["$1"],0),_instance_2i:t(1,2,null,["$2"],0),_static_0:s(0,null,["$0"],0),_static_1:s(1,null,["$1"],0),_static_2:s(2,null,["$2"],0),makeConstList:makeConstList,lazy:lazy,lazyFinal:lazyFinal,updateHolder:updateHolder,convertToFastObject:convertToFastObject,updateTypes:updateTypes,setOrUpdateInterceptorsByTag:setOrUpdateInterceptorsByTag,setOrUpdateLeafTags:setOrUpdateLeafTags}}()
function initializeDeferredHunk(a){x=v.types.length
a(hunkHelpers,v,w,$)}var J={
fZ(a,b,c,d){return{i:a,p:b,e:c,x:d}},
fb(a){var t,s,r,q,p,o="_$dart_js",n=a[v.dispatchPropertyName]
if(n==null)if($.fX==null){A.kn()
n=a[v.dispatchPropertyName]}if(n!=null){t=n.p
if(!1===t)return n.i
if(!0===t)return a
s=Object.getPrototypeOf(a)
if(t===s)return n.i
if(n.e===s)throw A.d(A.hy("Return interceptor for "+A.n(t(a,n))))}r=a.constructor
if(r==null)q=null
else{p=$.eE
if(p==null)p=$.eE=A.fa(o)
q=r[p]}if(q!=null)return q
q=A.ks(a)
if(q!=null)return q
if(typeof a=="function")return B.a5
t=Object.getPrototypeOf(a)
if(t==null)return B.F
if(t===Object.prototype)return B.F
if(typeof r=="function"){p=$.eE
if(p==null)p=$.eE=A.fa(o)
Object.defineProperty(r,p,{value:B.y,enumerable:false,writable:true,configurable:true})
return B.y}return B.y},
hl(a,b){if(a<0||a>4294967295)throw A.d(A.aC(a,0,4294967295,"length",null))
return J.iP(new Array(a),b)},
hm(a,b){if(a<0)throw A.d(A.u("Length must be a non-negative integer: "+a,null))
return A.b(new Array(a),b.h("p<0>"))},
aL(a,b){if(a<0)throw A.d(A.u("Length must be a non-negative integer: "+a,null))
return A.b(new Array(a),b.h("p<0>"))},
iP(a,b){var t=A.b(a,b.h("p<0>"))
t.$flags=1
return t},
iQ(a,b){var t=u.c
return J.iu(t.a(a),t.a(b))},
bh(a){if(typeof a=="number"){if(Math.floor(a)==a)return J.bn.prototype
return J.bX.prototype}if(typeof a=="string")return J.aM.prototype
if(a==null)return J.bW.prototype
if(typeof a=="boolean")return J.bV.prototype
if(Array.isArray(a))return J.p.prototype
if(typeof a!="object"){if(typeof a=="function")return J.aA.prototype
if(typeof a=="symbol")return J.bq.prototype
if(typeof a=="bigint")return J.bo.prototype
return a}if(a instanceof A.A)return a
return J.fb(a)},
cv(a){if(typeof a=="string")return J.aM.prototype
if(a==null)return a
if(Array.isArray(a))return J.p.prototype
if(typeof a!="object"){if(typeof a=="function")return J.aA.prototype
if(typeof a=="symbol")return J.bq.prototype
if(typeof a=="bigint")return J.bo.prototype
return a}if(a instanceof A.A)return a
return J.fb(a)},
a6(a){if(a==null)return a
if(Array.isArray(a))return J.p.prototype
if(typeof a!="object"){if(typeof a=="function")return J.aA.prototype
if(typeof a=="symbol")return J.bq.prototype
if(typeof a=="bigint")return J.bo.prototype
return a}if(a instanceof A.A)return a
return J.fb(a)},
kg(a){if(typeof a=="number"){if(Math.floor(a)==a)return J.bn.prototype
return J.bX.prototype}if(a==null)return a
if(!(a instanceof A.A))return J.aF.prototype
return a},
kh(a){if(typeof a=="number")return J.b0.prototype
if(a==null)return a
if(!(a instanceof A.A))return J.aF.prototype
return a},
fV(a){if(typeof a=="number")return J.b0.prototype
if(typeof a=="string")return J.aM.prototype
if(a==null)return a
if(!(a instanceof A.A))return J.aF.prototype
return a},
ki(a){if(typeof a=="string")return J.aM.prototype
if(a==null)return a
if(!(a instanceof A.A))return J.aF.prototype
return a},
kj(a){if(a==null)return a
if(typeof a!="object"){if(typeof a=="function")return J.aA.prototype
if(typeof a=="symbol")return J.bq.prototype
if(typeof a=="bigint")return J.bo.prototype
return a}if(a instanceof A.A)return a
return J.fb(a)},
is(a,b){if(typeof a=="number"&&typeof b=="number")return a+b
return J.fV(a).j(a,b)},
O(a,b){if(a==null)return b==null
if(typeof a!="object")return b!=null&&a===b
return J.bh(a).S(a,b)},
dk(a,b){if(typeof a=="number"&&typeof b=="number")return a*b
return J.fV(a).k(a,b)},
dl(a,b){if(typeof a=="number"&&typeof b=="number")return a-b
return J.kh(a).q(a,b)},
c(a,b){if(typeof b==="number")if(Array.isArray(a)||typeof a=="string"||A.kr(a,a[v.dispatchPropertyName]))if(b>>>0===b&&b<a.length)return a[b]
return J.cv(a).i(a,b)},
a7(a,b,c){return J.a6(a).p(a,b,c)},
h2(a){if(typeof a==="number")return Math.abs(a)
return J.kg(a).bq(a)},
af(a,b){return J.a6(a).n(a,b)},
it(a,b){return J.a6(a).B(a,b)},
iu(a,b){return J.fV(a).T(a,b)},
h3(a,b){return J.a6(a).K(a,b)},
iv(a,b,c,d){return J.kj(a).a0(a,b,c,d)},
h4(a,b,c,d){return J.a6(a).ab(a,b,c,d)},
ad(a){return J.bh(a).gE(a)},
h5(a){return J.cv(a).gH(a)},
iw(a){return J.a6(a).gby(a)},
av(a){return J.a6(a).gv(a)},
ix(a){return J.a6(a).gai(a)},
y(a){return J.cv(a).gu(a)},
iy(a){return J.bh(a).gR(a)},
fz(a,b){return J.a6(a).ag(a,b)},
iz(a,b){return J.a6(a).aP(a,b)},
iA(a,b,c){return J.a6(a).ac(a,b,c)},
h6(a,b){return J.a6(a).aZ(a,b)},
iB(a,b){return J.ki(a).a5(a,b)},
iC(a,b){return J.a6(a).I(a,b)},
aV(a){return J.bh(a).m(a)},
cQ:function cQ(){},
bV:function bV(){},
bW:function bW(){},
bY:function bY(){},
aN:function aN(){},
cV:function cV(){},
aF:function aF(){},
aA:function aA(){},
bo:function bo(){},
bq:function bq(){},
p:function p(a){this.$ti=a},
cR:function cR(){},
dP:function dP(a){this.$ti=a},
aW:function aW(a,b,c){var _=this
_.a=a
_.b=b
_.c=0
_.d=null
_.$ti=c},
b0:function b0(){},
bn:function bn(){},
bX:function bX(){},
aM:function aM(){}},A={fF:function fF(){},
ho(a){return new A.br("Field '"+a+"' has been assigned during initialization.")},
iS(a){return new A.br("Field '"+a+"' has not been initialized.")},
iR(a){return new A.br("Field '"+a+"' has already been initialized.")},
aR(a,b){a=a+b&536870911
a=a+((a&524287)<<10)&536870911
return a^a>>>6},
fK(a){a=a+((a&67108863)<<3)&536870911
a^=a>>>11
return a+((a&16383)<<15)&536870911},
di(a,b,c){return a},
fY(a){var t,s
for(t=$.ab.length,s=0;s<t;++s)if(a===$.ab[s])return!0
return!1},
cb(a,b,c,d){A.e2(b,"start")
if(c!=null){A.e2(c,"end")
if(b>c)A.m(A.aC(b,0,c,"start",null))}return new A.ca(a,b,c,d.h("ca<0>"))},
iU(a,b,c,d){if(u.D.b(a))return new A.bK(a,b,c.h("@<0>").D(d).h("bK<1,2>"))
return new A.b2(a,b,c.h("@<0>").D(d).h("b2<1,2>"))},
bU(){return new A.c9("No element")},
br:function br(a){this.a=a},
e3:function e3(){},
v:function v(){},
I:function I(){},
ca:function ca(a,b,c,d){var _=this
_.a=a
_.b=b
_.c=c
_.$ti=d},
aj:function aj(a,b,c){var _=this
_.a=a
_.b=b
_.c=0
_.d=null
_.$ti=c},
b2:function b2(a,b,c){this.a=a
this.b=b
this.$ti=c},
bK:function bK(a,b,c){this.a=a
this.b=b
this.$ti=c},
c0:function c0(a,b,c){var _=this
_.a=null
_.b=a
_.c=b
_.$ti=c},
a2:function a2(a,b,c){this.a=a
this.b=b
this.$ti=c},
al:function al(a,b,c){this.a=a
this.b=b
this.$ti=c},
b6:function b6(a,b,c){this.a=a
this.b=b
this.$ti=c},
bL:function bL(a){this.$ti=a},
bM:function bM(a){this.$ti=a},
ah:function ah(){},
fA(a,b,c){var t,s,r,q,p,o,n,m=A.k(a),l=A.bt(new A.a0(a,m.h("a0<1>")),!0,b),k=l.length,j=0
for(;;){if(!(j<k)){t=!0
break}s=l[j]
if(typeof s!="string"||"__proto__"===s){t=!1
break}++j}if(t){r={}
for(q=0,j=0;j<l.length;l.length===k||(0,A.l)(l),++j,q=p){s=l[j]
c.a(a.i(0,s))
p=q+1
r[s]=q}o=A.bt(new A.ai(a,m.h("ai<2>")),!0,c)
n=new A.aX(r,o,b.h("@<0>").D(c).h("aX<1,2>"))
n.$keys=l
return n}return new A.bH(A.iT(a,b,c),b.h("@<0>").D(c).h("bH<1,2>"))},
hd(){throw A.d(A.d4("Cannot modify constant Set"))},
id(a){var t=A.ic(a)
if(t!=null)return t
return"minified:"+a},
kr(a,b){var t
if(b!=null){t=b.x
if(t!=null)return t}return u.aU.b(a)},
n(a){var t
if(typeof a=="string")return a
if(typeof a=="number"){if(a!==0)return""+a}else if(!0===a)return"true"
else if(!1===a)return"false"
else if(a==null)return"null"
t=J.aV(a)
return t},
cW(a){var t,s=$.ht
if(s==null)s=$.ht=Symbol("identityHashCode")
t=a[s]
if(t==null){t=Math.random()*0x3fffffff|0
a[s]=t}return t},
iY(a,b){var t,s=/^\s*[+-]?((0x[a-f0-9]+)|(\d+)|([a-z0-9]+))\s*$/i.exec(a)
if(s==null)return null
if(3>=s.length)return A.a(s,3)
t=s[3]
if(t!=null)return parseInt(a,10)
if(s[2]!=null)return parseInt(a,16)
return null},
cX(a){var t,s,r,q
if(a instanceof A.A)return A.a4(A.W(a),null)
t=J.bh(a)
if(t===B.a4||t===B.a6||u.ak.b(a)){s=B.A(a)
if(s!=="Object"&&s!=="")return s
r=a.constructor
if(typeof r=="function"){q=r.name
if(typeof q=="string"&&q!=="Object"&&q!=="")return q}}return A.a4(A.W(a),null)},
hu(a){var t,s,r
if(a==null||typeof a=="number"||A.fS(a))return J.aV(a)
if(typeof a=="string")return JSON.stringify(a)
if(a instanceof A.Z)return a.m(0)
if(a instanceof A.aG)return a.bm(!0)
t=$.ir()
for(s=0;s<1;++s){r=t[s].cQ(a)
if(r!=null)return r}return"Instance of '"+A.cX(a)+"'"},
iW(){return Date.now()},
iX(){var t,s
if($.e0!==0)return
$.e0=1000
if(typeof window=="undefined")return
t=window
if(t==null)return
if(!!t.dartUseDateNowForTicks)return
s=t.performance
if(s==null)return
if(typeof s.now!="function")return
$.e0=1e6
$.e1=new A.e_(s)},
T(a){var t
if(a<=65535)return String.fromCharCode(a)
if(a<=1114111){t=a-65536
return String.fromCharCode((B.f.bi(t,10)|55296)>>>0,t&1023|56320)}throw A.d(A.aC(a,0,1114111,null,null))},
z(a){throw A.d(A.i3(a))},
a(a,b){if(a==null)J.y(a)
throw A.d(A.dj(a,b))},
dj(a,b){var t,s="index"
if(!A.hX(b))return new A.an(!0,b,s,null)
t=A.t(J.y(a))
if(b<0||b>=t)return A.dO(b,t,a,null,s)
return A.iZ(b,s)},
kd(a,b,c){if(a>c)return A.aC(a,0,c,"start",null)
if(b!=null)if(b<a||b>c)return A.aC(b,a,c,"end",null)
return new A.an(!0,b,"end",null)},
i3(a){return new A.an(!0,a,null,null)},
d(a){return A.G(a,new Error())},
G(a,b){var t
if(a==null)a=new A.cc()
b.dartException=a
t=A.kE
if("defineProperty" in Object){Object.defineProperty(b,"message",{get:t})
b.name=""}else b.toString=t
return b},
kE(){return J.aV(this.dartException)},
m(a,b){throw A.G(a,b==null?new Error():b)},
q(a,b,c){var t
if(b==null)b=0
if(c==null)c=0
t=Error()
A.m(A.jy(a,b,c),t)},
jy(a,b,c){var t,s,r,q,p,o,n,m,l
if(typeof b=="string")t=b
else{s="[]=;add;removeWhere;retainWhere;removeRange;setRange;setInt8;setInt16;setInt32;setUint8;setUint16;setUint32;setFloat32;setFloat64".split(";")
r=s.length
q=b
if(q>r){c=q/r|0
q%=r}t=s[q]}p=typeof c=="string"?c:"modify;remove from;add to".split(";")[c]
o=u.j.b(a)?"list":"ByteData"
n=a.$flags|0
m="a "
if((n&4)!==0)l="constant "
else if((n&2)!==0){l="unmodifiable "
m="an "}else l=(n&1)!==0?"fixed-length ":""
return new A.ce("'"+t+"': Cannot "+p+" "+m+l+o)},
l(a){throw A.d(A.a_(a))},
aE(a){var t,s,r,q,p,o
a=A.kx(a.replace(String({}),"$receiver$"))
t=a.match(/\\\$[a-zA-Z]+\\\$/g)
if(t==null)t=A.b([],u.s)
s=t.indexOf("\\$arguments\\$")
r=t.indexOf("\\$argumentsExpr\\$")
q=t.indexOf("\\$expr\\$")
p=t.indexOf("\\$method\\$")
o=t.indexOf("\\$receiver\\$")
return new A.e8(a.replace(new RegExp("\\\\\\$arguments\\\\\\$","g"),"((?:x|[^x])*)").replace(new RegExp("\\\\\\$argumentsExpr\\\\\\$","g"),"((?:x|[^x])*)").replace(new RegExp("\\\\\\$expr\\\\\\$","g"),"((?:x|[^x])*)").replace(new RegExp("\\\\\\$method\\\\\\$","g"),"((?:x|[^x])*)").replace(new RegExp("\\\\\\$receiver\\\\\\$","g"),"((?:x|[^x])*)"),s,r,q,p,o)},
e9(a){return function($expr$){var $argumentsExpr$="$arguments$"
try{$expr$.$method$($argumentsExpr$)}catch(t){return t.message}}(a)},
hx(a){return function($expr$){try{$expr$.$method$}catch(t){return t.message}}(a)},
fG(a,b){var t=b==null,s=t?null:b.method
return new A.cS(a,s,t?null:b.receiver)},
cx(a){if(a==null)return new A.dZ(a)
if(typeof a!=="object")return a
if("dartException" in a)return A.bj(a,a.dartException)
return A.k7(a)},
bj(a,b){if(u.G.b(b))if(b.$thrownJsError==null)b.$thrownJsError=a
return b},
k7(a){var t,s,r,q,p,o,n,m,l,k,j,i,h
if(!("message" in a))return a
t=a.message
if("number" in a&&typeof a.number=="number"){s=a.number
r=s&65535
if((B.f.bi(s,16)&8191)===10)switch(r){case 438:return A.bj(a,A.fG(A.n(t)+" (Error "+r+")",null))
case 445:case 5007:A.n(t)
return A.bj(a,new A.c5())}}if(a instanceof TypeError){q=$.ig()
p=$.ih()
o=$.ii()
n=$.ij()
m=$.im()
l=$.io()
k=$.il()
$.ik()
j=$.iq()
i=$.ip()
h=q.P(t)
if(h!=null)return A.bj(a,A.fG(A.N(t),h))
else{h=p.P(t)
if(h!=null){h.method="call"
return A.bj(a,A.fG(A.N(t),h))}else if(o.P(t)!=null||n.P(t)!=null||m.P(t)!=null||l.P(t)!=null||k.P(t)!=null||n.P(t)!=null||j.P(t)!=null||i.P(t)!=null){A.N(t)
return A.bj(a,new A.c5())}}return A.bj(a,new A.d3(typeof t=="string"?t:""))}if(a instanceof RangeError){if(typeof t=="string"&&t.indexOf("call stack")!==-1)return new A.c8()
t=function(b){try{return String(b)}catch(g){}return null}(a)
return A.bj(a,new A.an(!1,null,null,typeof t=="string"?t.replace(/^RangeError:\s*/,""):t))}if(typeof InternalError=="function"&&a instanceof InternalError)if(typeof t=="string"&&t==="too much recursion")return new A.c8()
return a},
i9(a){if(a==null)return J.ad(a)
if(typeof a=="object")return A.cW(a)
return J.ad(a)},
kf(a,b){var t,s,r,q=a.length
for(t=0;t<q;t=r){s=t+1
r=s+1
b.p(0,a[t],a[s])}return b},
jJ(a,b,c,d,e,f){u.Z.a(a)
switch(A.t(b)){case 0:return a.$0()
case 1:return a.$1(c)
case 2:return a.$2(c,d)
case 3:return a.$3(c,d,e)
case 4:return a.$4(c,d,e,f)}throw A.d(new A.eD("Unsupported number of arguments for wrapped closure"))},
k9(a,b){var t=a.$identity
if(!!t)return t
t=A.ka(a,b)
a.$identity=t
return t},
ka(a,b){var t
switch(b){case 0:t=a.$0
break
case 1:t=a.$1
break
case 2:t=a.$2
break
case 3:t=a.$3
break
case 4:t=a.$4
break
default:t=null}if(t!=null)return t.bind(a)
return function(c,d,e){return function(f,g,h,i){return e(c,d,f,g,h,i)}}(a,b,A.jJ)},
iK(a1){var t,s,r,q,p,o,n,m,l,k,j=a1.co,i=a1.iS,h=a1.iI,g=a1.nDA,f=a1.aI,e=a1.fs,d=a1.cs,c=e[0],b=d[0],a=j[c],a0=a1.fT
a0.toString
t=i?Object.create(new A.d0().constructor.prototype):Object.create(new A.bk(null,null).constructor.prototype)
t.$initialize=t.constructor
s=i?function static_tear_off(){this.$initialize()}:function tear_off(a2,a3){this.$initialize(a2,a3)}
t.constructor=s
s.prototype=t
t.$_name=c
t.$_target=a
r=!i
if(r)q=A.hb(c,a,h,g)
else{t.$static_name=c
q=a}t.$S=A.iG(a0,i,h)
t[b]=q
for(p=q,o=1;o<e.length;++o){n=e[o]
if(typeof n=="string"){m=j[n]
l=n
n=m}else l=""
k=d[o]
if(k!=null){if(r)n=A.hb(l,n,h,g)
t[k]=n}if(o===f)p=n}t.$C=p
t.$R=a1.rC
t.$D=a1.dV
return s},
iG(a,b,c){if(typeof a=="number")return a
if(typeof a=="string"){if(b)throw A.d("Cannot compute signature for static tearoff.")
return function(d,e){return function(){return e(this,d)}}(a,A.iE)}throw A.d("Error in functionType of tearoff")},
iH(a,b,c,d){var t=A.ha
switch(b?-1:a){case 0:return function(e,f){return function(){return f(this)[e]()}}(c,t)
case 1:return function(e,f){return function(g){return f(this)[e](g)}}(c,t)
case 2:return function(e,f){return function(g,h){return f(this)[e](g,h)}}(c,t)
case 3:return function(e,f){return function(g,h,i){return f(this)[e](g,h,i)}}(c,t)
case 4:return function(e,f){return function(g,h,i,j){return f(this)[e](g,h,i,j)}}(c,t)
case 5:return function(e,f){return function(g,h,i,j,k){return f(this)[e](g,h,i,j,k)}}(c,t)
default:return function(e,f){return function(){return e.apply(f(this),arguments)}}(d,t)}},
hb(a,b,c,d){if(c)return A.iJ(a,b,d)
return A.iH(b.length,d,a,b)},
iI(a,b,c,d){var t=A.ha,s=A.iF
switch(b?-1:a){case 0:throw A.d(new A.cY("Intercepted function with no arguments."))
case 1:return function(e,f,g){return function(){return f(this)[e](g(this))}}(c,s,t)
case 2:return function(e,f,g){return function(h){return f(this)[e](g(this),h)}}(c,s,t)
case 3:return function(e,f,g){return function(h,i){return f(this)[e](g(this),h,i)}}(c,s,t)
case 4:return function(e,f,g){return function(h,i,j){return f(this)[e](g(this),h,i,j)}}(c,s,t)
case 5:return function(e,f,g){return function(h,i,j,k){return f(this)[e](g(this),h,i,j,k)}}(c,s,t)
case 6:return function(e,f,g){return function(h,i,j,k,l){return f(this)[e](g(this),h,i,j,k,l)}}(c,s,t)
default:return function(e,f,g){return function(){var r=[g(this)]
Array.prototype.push.apply(r,arguments)
return e.apply(f(this),r)}}(d,s,t)}},
iJ(a,b,c){var t,s
if($.h8==null)$.h8=A.h7("interceptor")
if($.h9==null)$.h9=A.h7("receiver")
t=b.length
s=A.iI(t,c,a,b)
return s},
fU(a){return A.iK(a)},
iE(a,b){return A.cs(v.typeUniverse,A.W(a.a),b)},
ha(a){return a.a},
iF(a){return a.b},
h7(a){var t,s,r,q=new A.bk("receiver","interceptor"),p=Object.getOwnPropertyNames(q)
p.$flags=1
t=p
for(p=t.length,s=0;s<p;++s){r=t[s]
if(q[r]===a)return r}throw A.d(A.u("Field name "+a+" not found.",null))},
fa(a){return v.getIsolateTag(a)},
ks(a){var t,s,r,q,p,o=A.N($.i6.$1(a)),n=$.f9[o]
if(n!=null){Object.defineProperty(a,v.dispatchPropertyName,{value:n,enumerable:false,writable:true,configurable:true})
return n.i}t=$.ff[o]
if(t!=null)return t
s=v.interceptorsByTag[o]
if(s==null){r=A.fO($.i2.$2(a,o))
if(r!=null){n=$.f9[r]
if(n!=null){Object.defineProperty(a,v.dispatchPropertyName,{value:n,enumerable:false,writable:true,configurable:true})
return n.i}t=$.ff[r]
if(t!=null)return t
s=v.interceptorsByTag[r]
o=r}}if(s==null)return null
t=s.prototype
q=o[0]
if(q==="!"){n=A.fi(t)
$.f9[o]=n
Object.defineProperty(a,v.dispatchPropertyName,{value:n,enumerable:false,writable:true,configurable:true})
return n.i}if(q==="~"){$.ff[o]=t
return t}if(q==="-"){p=A.fi(t)
Object.defineProperty(Object.getPrototypeOf(a),v.dispatchPropertyName,{value:p,enumerable:false,writable:true,configurable:true})
return p.i}if(q==="+")return A.ia(a,t)
if(q==="*")throw A.d(A.hy(o))
if(v.leafTags[o]===true){p=A.fi(t)
Object.defineProperty(Object.getPrototypeOf(a),v.dispatchPropertyName,{value:p,enumerable:false,writable:true,configurable:true})
return p.i}else return A.ia(a,t)},
ia(a,b){var t=Object.getPrototypeOf(a)
Object.defineProperty(t,v.dispatchPropertyName,{value:J.fZ(b,t,null,null),enumerable:false,writable:true,configurable:true})
return b},
fi(a){return J.fZ(a,!1,null,!!a.$ibp)},
ku(a,b,c){var t=b.prototype
if(v.leafTags[a]===true)return A.fi(t)
else return J.fZ(t,c,null,null)},
kn(){if(!0===$.fX)return
$.fX=!0
A.ko()},
ko(){var t,s,r,q,p,o,n,m
$.f9=Object.create(null)
$.ff=Object.create(null)
A.km()
t=v.interceptorsByTag
s=Object.getOwnPropertyNames(t)
if(typeof window!="undefined"){window
r=function(){}
for(q=0;q<s.length;++q){p=s[q]
o=$.ib.$1(p)
if(o!=null){n=A.ku(p,t[p],o)
if(n!=null){Object.defineProperty(o,v.dispatchPropertyName,{value:n,enumerable:false,writable:true,configurable:true})
r.prototype=o}}}}for(q=0;q<s.length;++q){p=s[q]
if(/^[A-Za-z_]/.test(p)){m=t[p]
t["!"+p]=m
t["~"+p]=m
t["-"+p]=m
t["+"+p]=m
t["*"+p]=m}}},
km(){var t,s,r,q,p,o,n=B.L()
n=A.bD(B.M,A.bD(B.N,A.bD(B.z,A.bD(B.z,A.bD(B.O,A.bD(B.P,A.bD(B.Q(B.A),n)))))))
if(typeof dartNativeDispatchHooksTransformer!="undefined"){t=dartNativeDispatchHooksTransformer
if(typeof t=="function")t=[t]
if(Array.isArray(t))for(s=0;s<t.length;++s){r=t[s]
if(typeof r=="function")n=r(n)||n}}q=n.getTag
p=n.getUnknownTag
o=n.prototypeForTag
$.i6=new A.fc(q)
$.i2=new A.fd(p)
$.ib=new A.fe(o)},
bD(a,b){return a(b)||b},
kc(a,b){var t=b.length,s=v.rttc[""+t+";"+a]
if(s==null)return null
if(t===0)return s
if(t===s.length)return s.apply(null,b)
return s(b)},
kx(a){if(/[[\]{}()*+?.\\^$|]/.test(a))return a.replace(/[[\]{}()*+?.\\^$|]/g,"\\$&")
return a},
bd:function bd(a,b){this.a=a
this.b=b},
be:function be(a,b,c){this.a=a
this.b=b
this.c=c},
bH:function bH(a,b){this.a=a
this.$ti=b},
bG:function bG(){},
dw:function dw(a,b,c){this.a=a
this.b=b
this.c=c},
aX:function aX(a,b,c){this.a=a
this.b=b
this.$ti=c},
cg:function cg(a,b){this.a=a
this.$ti=b},
b9:function b9(a,b,c){var _=this
_.a=a
_.b=b
_.c=0
_.d=null
_.$ti=c},
bI:function bI(){},
bJ:function bJ(a,b,c){this.a=a
this.b=b
this.$ti=c},
cP:function cP(){},
bm:function bm(a,b){this.a=a
this.$ti=b},
e_:function e_(a){this.a=a},
c7:function c7(){},
e8:function e8(a,b,c,d,e,f){var _=this
_.a=a
_.b=b
_.c=c
_.d=d
_.e=e
_.f=f},
c5:function c5(){},
cS:function cS(a,b,c){this.a=a
this.b=b
this.c=c},
d3:function d3(a){this.a=a},
dZ:function dZ(a){this.a=a},
Z:function Z(){},
cB:function cB(){},
cC:function cC(){},
d1:function d1(){},
d0:function d0(){},
bk:function bk(a,b){this.a=a
this.b=b},
cY:function cY(a){this.a=a},
aB:function aB(a){var _=this
_.a=0
_.f=_.e=_.d=_.c=_.b=null
_.r=0
_.$ti=a},
dQ:function dQ(a){this.a=a},
dU:function dU(a,b){this.a=a
this.b=b
this.c=null},
a0:function a0(a,b){this.a=a
this.$ti=b},
ar:function ar(a,b,c,d){var _=this
_.a=a
_.b=b
_.c=c
_.d=null
_.$ti=d},
ai:function ai(a,b){this.a=a
this.$ti=b},
Q:function Q(a,b,c,d){var _=this
_.a=a
_.b=b
_.c=c
_.d=null
_.$ti=d},
aa:function aa(a,b){this.a=a
this.$ti=b},
c_:function c_(a,b,c,d){var _=this
_.a=a
_.b=b
_.c=c
_.d=null
_.$ti=d},
fc:function fc(a){this.a=a},
fd:function fd(a){this.a=a},
fe:function fe(a){this.a=a},
aG:function aG(){},
bx:function bx(){},
by:function by(){},
R(a){var t,s
if(u.e.b(a))return a
t=A.a1(a.length,null,!1,u.z)
for(s=0;s<a.length;++s)B.a.p(t,s,a[s])
return t},
iV(a){return new Float64Array(a)},
fP(a,b,c){if(a>>>0!==a||a>=c)throw A.d(A.dj(b,a))},
jw(a,b,c){var t
if(!(a>>>0!==a))t=b>>>0!==b||a>b||b>c
else t=!0
if(t)throw A.d(A.kd(a,b,c))
return b},
bv:function bv(){},
c3:function c3(){},
as:function as(){},
b3:function b3(){},
b4:function b4(){},
c1:function c1(){},
c2:function c2(){},
ch:function ch(){},
ci:function ci(){},
cj:function cj(){},
ck:function ck(){},
fJ(a,b){var t=b.c
return t==null?b.c=A.cq(a,"hh",[b.x]):t},
hv(a){var t=a.w
if(t===6||t===7)return A.hv(a.x)
return t===11||t===12},
j_(a){return a.as},
aJ(a){return A.eV(v.typeUniverse,a,!1)},
kq(a,b){var t,s,r,q,p
if(a==null)return null
t=b.y
s=a.Q
if(s==null)s=a.Q=new Map()
r=b.as
q=s.get(r)
if(q!=null)return q
p=A.aU(v.typeUniverse,a.x,t,0)
s.set(r,p)
return p},
aU(a0,a1,a2,a3){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a=a1.w
switch(a){case 5:case 1:case 2:case 3:case 4:return a1
case 6:t=a1.x
s=A.aU(a0,t,a2,a3)
if(s===t)return a1
return A.hG(a0,s,!0)
case 7:t=a1.x
s=A.aU(a0,t,a2,a3)
if(s===t)return a1
return A.hF(a0,s,!0)
case 8:r=a1.y
q=A.bC(a0,r,a2,a3)
if(q===r)return a1
return A.cq(a0,a1.x,q)
case 9:p=a1.x
o=A.aU(a0,p,a2,a3)
n=a1.y
m=A.bC(a0,n,a2,a3)
if(o===p&&m===n)return a1
return A.fM(a0,o,m)
case 10:l=a1.x
k=a1.y
j=A.bC(a0,k,a2,a3)
if(j===k)return a1
return A.hH(a0,l,j)
case 11:i=a1.x
h=A.aU(a0,i,a2,a3)
g=a1.y
f=A.k4(a0,g,a2,a3)
if(h===i&&f===g)return a1
return A.hE(a0,h,f)
case 12:e=a1.y
a3+=e.length
d=A.bC(a0,e,a2,a3)
p=a1.x
o=A.aU(a0,p,a2,a3)
if(d===e&&o===p)return a1
return A.fN(a0,o,d,!0)
case 13:c=a1.x
if(c<a3)return a1
b=a2[c-a3]
if(b==null)return a1
return b
default:throw A.d(A.cA("Attempted to substitute unexpected RTI kind "+a))}},
bC(a,b,c,d){var t,s,r,q,p=b.length,o=A.eW(p)
for(t=!1,s=0;s<p;++s){r=b[s]
q=A.aU(a,r,c,d)
if(q!==r)t=!0
o[s]=q}return t?o:b},
k5(a,b,c,d){var t,s,r,q,p,o,n=b.length,m=A.eW(n)
for(t=!1,s=0;s<n;s+=3){r=b[s]
q=b[s+1]
p=b[s+2]
o=A.aU(a,p,c,d)
if(o!==p)t=!0
m.splice(s,3,r,q,o)}return t?m:b},
k4(a,b,c,d){var t,s=b.a,r=A.bC(a,s,c,d),q=b.b,p=A.bC(a,q,c,d),o=b.c,n=A.k5(a,o,c,d)
if(r===s&&p===q&&n===o)return b
t=new A.d7()
t.a=r
t.b=p
t.c=n
return t},
b(a,b){a[v.arrayRti]=b
return a},
f8(a){var t=a.$S
if(t!=null){if(typeof t=="number")return A.kl(t)
return a.$S()}return null},
kp(a,b){var t
if(A.hv(b))if(a instanceof A.Z){t=A.f8(a)
if(t!=null)return t}return A.W(a)},
W(a){if(a instanceof A.A)return A.k(a)
if(Array.isArray(a))return A.D(a)
return A.fR(J.bh(a))},
D(a){var t=a[v.arrayRti],s=u.b
if(t==null)return s
if(t.constructor!==s.constructor)return s
return t},
k(a){var t=a.$ti
return t!=null?t:A.fR(a)},
fR(a){var t=a.constructor,s=t.$ccache
if(s!=null)return s
return A.jH(a,t)},
jH(a,b){var t=a instanceof A.Z?Object.getPrototypeOf(Object.getPrototypeOf(a)).constructor:b,s=A.jm(v.typeUniverse,t.name)
b.$ccache=s
return s},
kl(a){var t,s=v.types,r=s[a]
if(typeof r=="string"){t=A.eV(v.typeUniverse,r,!1)
s[a]=t
return t}return r},
kk(a){return A.aI(A.k(a))},
fW(a){var t=A.f8(a)
return A.aI(t==null?A.W(a):t)},
fT(a){var t
if(a instanceof A.aG)return A.ke(a.$r,a.aC())
t=a instanceof A.Z?A.f8(a):null
if(t!=null)return t
if(u.dm.b(a))return J.iy(a).a
if(Array.isArray(a))return A.D(a)
return A.W(a)},
aI(a){var t=a.r
return t==null?a.r=new A.eU(a):t},
ke(a,b){var t,s,r=b,q=r.length
if(q===0)return u.bQ
if(0>=q)return A.a(r,0)
t=A.cs(v.typeUniverse,A.fT(r[0]),"@<0>")
for(s=1;s<q;++s){if(!(s<r.length))return A.a(r,s)
t=A.hJ(v.typeUniverse,t,A.fT(r[s]))}return A.cs(v.typeUniverse,t,a)},
fx(a){return A.aI(A.eV(v.typeUniverse,a,!1))},
jG(a){var t=this
t.b=A.k3(t)
return t.b(a)},
k3(a){var t,s,r,q,p
if(a===u.K)return A.jP
if(A.bi(a))return A.jT
t=a.w
if(t===6)return A.jE
if(t===1)return A.hZ
if(t===7)return A.jK
s=A.k0(a)
if(s!=null)return s
if(t===8){r=a.x
if(a.y.every(A.bi)){a.f="$i"+r
if(r==="f")return A.jN
if(a===u.m)return A.jM
return A.jS}}else if(t===10){q=A.kc(a.x,a.y)
p=q==null?A.hZ:q
return p==null?A.hP(p):p}return A.jC},
k0(a){if(a.w===8){if(a===u.S)return A.hX
if(a===u.i||a===u.o)return A.jO
if(a===u.N)return A.jR
if(a===u.v)return A.fS}return null},
jF(a){var t=this,s=A.jB
if(A.bi(t))s=A.js
else if(t===u.K)s=A.hP
else if(A.bF(t)){s=A.jD
if(t===u.h6)s=A.hN
else if(t===u.dk)s=A.fO
else if(t===u.fQ)s=A.jo
else if(t===u.cg)s=A.hO
else if(t===u.I)s=A.jp
else if(t===u.an)s=A.jr}else if(t===u.S)s=A.t
else if(t===u.N)s=A.N
else if(t===u.v)s=A.hM
else if(t===u.o)s=A.U
else if(t===u.i)s=A.am
else if(t===u.m)s=A.jq
t.a=s
return t.a(a)},
jC(a){var t=this
if(a==null)return A.bF(t)
return A.i7(v.typeUniverse,A.kp(a,t),t)},
jE(a){if(a==null)return!0
return this.x.b(a)},
jS(a){var t,s=this
if(a==null)return A.bF(s)
t=s.f
if(a instanceof A.A)return!!a[t]
return!!J.bh(a)[t]},
jN(a){var t,s=this
if(a==null)return A.bF(s)
if(typeof a!="object")return!1
if(Array.isArray(a))return!0
t=s.f
if(a instanceof A.A)return!!a[t]
return!!J.bh(a)[t]},
jM(a){var t=this
if(a==null)return!1
if(typeof a=="object"){if(a instanceof A.A)return!!a[t.f]
return!0}if(typeof a=="function")return!0
return!1},
hY(a){if(typeof a=="object"){if(a instanceof A.A)return u.m.b(a)
return!0}if(typeof a=="function")return!0
return!1},
jB(a){var t=this
if(a==null){if(A.bF(t))return a}else if(t.b(a))return a
throw A.G(A.hS(a,t),new Error())},
jD(a){var t=this
if(a==null||t.b(a))return a
throw A.G(A.hS(a,t),new Error())},
hS(a,b){return new A.bA("TypeError: "+A.hz(a,A.a4(b,null)))},
k8(a,b,c,d){if(A.i7(v.typeUniverse,a,b))return a
throw A.G(A.je("The type argument '"+A.a4(a,null)+"' is not a subtype of the type variable bound '"+A.a4(b,null)+"' of type variable '"+c+"' in '"+d+"'."),new Error())},
hz(a,b){return A.cH(a)+": type '"+A.a4(A.fT(a),null)+"' is not a subtype of type '"+b+"'"},
je(a){return new A.bA("TypeError: "+a)},
ae(a,b){return new A.bA("TypeError: "+A.hz(a,b))},
jK(a){var t=this
return t.x.b(a)||A.fJ(v.typeUniverse,t).b(a)},
jP(a){return a!=null},
hP(a){if(a!=null)return a
throw A.G(A.ae(a,"Object"),new Error())},
jT(a){return!0},
js(a){return a},
hZ(a){return!1},
fS(a){return!0===a||!1===a},
hM(a){if(!0===a)return!0
if(!1===a)return!1
throw A.G(A.ae(a,"bool"),new Error())},
jo(a){if(!0===a)return!0
if(!1===a)return!1
if(a==null)return a
throw A.G(A.ae(a,"bool?"),new Error())},
am(a){if(typeof a=="number")return a
throw A.G(A.ae(a,"double"),new Error())},
jp(a){if(typeof a=="number")return a
if(a==null)return a
throw A.G(A.ae(a,"double?"),new Error())},
hX(a){return typeof a=="number"&&Math.floor(a)===a},
t(a){if(typeof a=="number"&&Math.floor(a)===a)return a
throw A.G(A.ae(a,"int"),new Error())},
hN(a){if(typeof a=="number"&&Math.floor(a)===a)return a
if(a==null)return a
throw A.G(A.ae(a,"int?"),new Error())},
jO(a){return typeof a=="number"},
U(a){if(typeof a=="number")return a
throw A.G(A.ae(a,"num"),new Error())},
hO(a){if(typeof a=="number")return a
if(a==null)return a
throw A.G(A.ae(a,"num?"),new Error())},
jR(a){return typeof a=="string"},
N(a){if(typeof a=="string")return a
throw A.G(A.ae(a,"String"),new Error())},
fO(a){if(typeof a=="string")return a
if(a==null)return a
throw A.G(A.ae(a,"String?"),new Error())},
jq(a){if(A.hY(a))return a
throw A.G(A.ae(a,"JSObject"),new Error())},
jr(a){if(a==null)return a
if(A.hY(a))return a
throw A.G(A.ae(a,"JSObject?"),new Error())},
i_(a,b){var t,s,r
for(t="",s="",r=0;r<a.length;++r,s=", ")t+=s+A.a4(a[r],b)
return t},
jZ(a,b){var t,s,r,q,p,o,n=a.x,m=a.y
if(""===n)return"("+A.i_(m,b)+")"
t=m.length
s=n.split(",")
r=s.length-t
for(q="(",p="",o=0;o<t;++o,p=", "){q+=p
if(r===0)q+="{"
q+=A.a4(m[o],b)
if(r>=0)q+=" "+s[r];++r}return q+"})"},
hU(a2,a3,a4){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0=", ",a1=null
if(a4!=null){t=a4.length
if(a3==null)a3=A.b([],u.s)
else a1=a3.length
s=a3.length
for(r=t;r>0;--r)B.a.n(a3,"T"+(s+r))
for(q=u.X,p="<",o="",r=0;r<t;++r,o=a0){n=a3.length
m=n-1-r
if(!(m>=0))return A.a(a3,m)
p=p+o+a3[m]
l=a4[r]
k=l.w
if(!(k===2||k===3||k===4||k===5||l===q))p+=" extends "+A.a4(l,a3)}p+=">"}else p=""
q=a2.x
j=a2.y
i=j.a
h=i.length
g=j.b
f=g.length
e=j.c
d=e.length
c=A.a4(q,a3)
for(b="",a="",r=0;r<h;++r,a=a0)b+=a+A.a4(i[r],a3)
if(f>0){b+=a+"["
for(a="",r=0;r<f;++r,a=a0)b+=a+A.a4(g[r],a3)
b+="]"}if(d>0){b+=a+"{"
for(a="",r=0;r<d;r+=3,a=a0){b+=a
if(e[r+1])b+="required "
b+=A.a4(e[r+2],a3)+" "+e[r]}b+="}"}if(a1!=null){a3.toString
a3.length=a1}return p+"("+b+") => "+c},
a4(a,b){var t,s,r,q,p,o,n,m=a.w
if(m===5)return"erased"
if(m===2)return"dynamic"
if(m===3)return"void"
if(m===1)return"Never"
if(m===4)return"any"
if(m===6){t=a.x
s=A.a4(t,b)
r=t.w
return(r===11||r===12?"("+s+")":s)+"?"}if(m===7)return"FutureOr<"+A.a4(a.x,b)+">"
if(m===8){q=A.k6(a.x)
p=a.y
return p.length>0?q+("<"+A.i_(p,b)+">"):q}if(m===10)return A.jZ(a,b)
if(m===11)return A.hU(a,b,null)
if(m===12)return A.hU(a.x,b,a.y)
if(m===13){o=a.x
n=b.length
o=n-1-o
if(!(o>=0&&o<n))return A.a(b,o)
return b[o]}return"?"},
k6(a){var t=A.ic(a)
if(t!=null)return t
return"minified:"+a},
jn(a,b){var t=a.tR[b]
while(typeof t=="string")t=a.tR[t]
return t},
jm(a,b){var t,s,r,q,p,o=a.eT,n=o[b]
if(n==null)return A.eV(a,b,!1)
else if(typeof n=="number"){t=n
s=A.cr(a,5,"#")
r=A.eW(t)
for(q=0;q<t;++q)r[q]=s
p=A.cq(a,b,r)
o[b]=p
return p}else return n},
jl(a,b){return A.hK(a.tR,b)},
jk(a,b){return A.hK(a.eT,b)},
eV(a,b,c){var t,s=a.eC,r=s.get(b)
if(r!=null)return r
t=A.hI(a,null,b,!1)
s.set(b,t)
return t},
cs(a,b,c){var t,s,r=b.z
if(r==null)r=b.z=new Map()
t=r.get(c)
if(t!=null)return t
s=A.hI(a,b,c,!0)
r.set(c,s)
return s},
hJ(a,b,c){var t,s,r,q=b.Q
if(q==null)q=b.Q=new Map()
t=c.as
s=q.get(t)
if(s!=null)return s
r=A.fM(a,b,c.w===9?c.y:[c])
q.set(t,r)
return r},
hI(a,b,c,d){return A.jc(A.j6(a,b,c,d))},
aT(a,b){b.a=A.jF
b.b=A.jG
return b},
cr(a,b,c){var t,s,r=a.eC.get(c)
if(r!=null)return r
t=new A.ak(null,null)
t.w=b
t.as=c
s=A.aT(a,t)
a.eC.set(c,s)
return s},
hG(a,b,c){var t,s=b.as+"?",r=a.eC.get(s)
if(r!=null)return r
t=A.ji(a,b,s,c)
a.eC.set(s,t)
return t},
ji(a,b,c,d){var t,s,r
if(d){t=b.w
s=!0
if(!A.bi(b))if(!(b===u.P||b===u.T))if(t!==6)s=t===7&&A.bF(b.x)
if(s)return b
else if(t===1)return u.P}r=new A.ak(null,null)
r.w=6
r.x=b
r.as=c
return A.aT(a,r)},
hF(a,b,c){var t,s=b.as+"/",r=a.eC.get(s)
if(r!=null)return r
t=A.jg(a,b,s,c)
a.eC.set(s,t)
return t},
jg(a,b,c,d){var t,s
if(d){t=b.w
if(A.bi(b)||b===u.K)return b
else if(t===1)return A.cq(a,"hh",[b])
else if(b===u.P||b===u.T)return u.eH}s=new A.ak(null,null)
s.w=7
s.x=b
s.as=c
return A.aT(a,s)},
jj(a,b){var t,s,r=""+b+"^",q=a.eC.get(r)
if(q!=null)return q
t=new A.ak(null,null)
t.w=13
t.x=b
t.as=r
s=A.aT(a,t)
a.eC.set(r,s)
return s},
cp(a){var t,s,r,q=a.length
for(t="",s="",r=0;r<q;++r,s=",")t+=s+a[r].as
return t},
jf(a){var t,s,r,q,p,o=a.length
for(t="",s="",r=0;r<o;r+=3,s=","){q=a[r]
p=a[r+1]?"!":":"
t+=s+q+p+a[r+2].as}return t},
cq(a,b,c){var t,s,r,q=b
if(c.length>0)q+="<"+A.cp(c)+">"
t=a.eC.get(q)
if(t!=null)return t
s=new A.ak(null,null)
s.w=8
s.x=b
s.y=c
if(c.length>0)s.c=c[0]
s.as=q
r=A.aT(a,s)
a.eC.set(q,r)
return r},
fM(a,b,c){var t,s,r,q,p,o
if(b.w===9){t=b.x
s=b.y.concat(c)}else{s=c
t=b}r=t.as+(";<"+A.cp(s)+">")
q=a.eC.get(r)
if(q!=null)return q
p=new A.ak(null,null)
p.w=9
p.x=t
p.y=s
p.as=r
o=A.aT(a,p)
a.eC.set(r,o)
return o},
hH(a,b,c){var t,s,r="+"+(b+"("+A.cp(c)+")"),q=a.eC.get(r)
if(q!=null)return q
t=new A.ak(null,null)
t.w=10
t.x=b
t.y=c
t.as=r
s=A.aT(a,t)
a.eC.set(r,s)
return s},
hE(a,b,c){var t,s,r,q,p,o=b.as,n=c.a,m=n.length,l=c.b,k=l.length,j=c.c,i=j.length,h="("+A.cp(n)
if(k>0){t=m>0?",":""
h+=t+"["+A.cp(l)+"]"}if(i>0){t=m>0?",":""
h+=t+"{"+A.jf(j)+"}"}s=o+(h+")")
r=a.eC.get(s)
if(r!=null)return r
q=new A.ak(null,null)
q.w=11
q.x=b
q.y=c
q.as=s
p=A.aT(a,q)
a.eC.set(s,p)
return p},
fN(a,b,c,d){var t,s=b.as+("<"+A.cp(c)+">"),r=a.eC.get(s)
if(r!=null)return r
t=A.jh(a,b,c,s,d)
a.eC.set(s,t)
return t},
jh(a,b,c,d,e){var t,s,r,q,p,o,n,m
if(e){t=c.length
s=A.eW(t)
for(r=0,q=0;q<t;++q){p=c[q]
if(p.w===1){s[q]=p;++r}}if(r>0){o=A.aU(a,b,s,0)
n=A.bC(a,c,s,0)
return A.fN(a,o,n,c!==n)}}m=new A.ak(null,null)
m.w=12
m.x=b
m.y=c
m.as=d
return A.aT(a,m)},
j6(a,b,c,d){return{u:a,e:b,r:c,s:[],p:0,n:d}},
jc(a){var t,s,r,q,p,o,n,m=a.r,l=a.s
for(t=m.length,s=0;s<t;){r=m.charCodeAt(s)
if(r>=48&&r<=57)s=A.j8(s+1,r,m,l)
else if((((r|32)>>>0)-97&65535)<26||r===95||r===36||r===124)s=A.hB(a,s,m,l,!1)
else if(r===46)s=A.hB(a,s,m,l,!0)
else{++s
switch(r){case 44:break
case 58:l.push(!1)
break
case 33:l.push(!0)
break
case 59:l.push(A.bc(a.u,a.e,l.pop()))
break
case 94:l.push(A.jj(a.u,l.pop()))
break
case 35:l.push(A.cr(a.u,5,"#"))
break
case 64:l.push(A.cr(a.u,2,"@"))
break
case 126:l.push(A.cr(a.u,3,"~"))
break
case 60:l.push(a.p)
a.p=l.length
break
case 62:A.ja(a,l)
break
case 38:A.j9(a,l)
break
case 63:q=a.u
l.push(A.hG(q,A.bc(q,a.e,l.pop()),a.n))
break
case 47:q=a.u
l.push(A.hF(q,A.bc(q,a.e,l.pop()),a.n))
break
case 40:l.push(-3)
l.push(a.p)
a.p=l.length
break
case 41:A.j7(a,l)
break
case 91:l.push(a.p)
a.p=l.length
break
case 93:p=l.splice(a.p)
A.hC(a.u,a.e,p)
a.p=l.pop()
l.push(p)
l.push(-1)
break
case 123:l.push(a.p)
a.p=l.length
break
case 125:p=l.splice(a.p)
A.jd(a.u,a.e,p)
a.p=l.pop()
l.push(p)
l.push(-2)
break
case 43:o=m.indexOf("(",s)
l.push(m.substring(s,o))
l.push(-4)
l.push(a.p)
a.p=l.length
s=o+1
break
default:throw"Bad character "+r}}}n=l.pop()
return A.bc(a.u,a.e,n)},
j8(a,b,c,d){var t,s,r=b-48
for(t=c.length;a<t;++a){s=c.charCodeAt(a)
if(!(s>=48&&s<=57))break
r=r*10+(s-48)}d.push(r)
return a},
hB(a,b,c,d,e){var t,s,r,q,p,o,n=b+1
for(t=c.length;n<t;++n){s=c.charCodeAt(n)
if(s===46){if(e)break
e=!0}else{if(!((((s|32)>>>0)-97&65535)<26||s===95||s===36||s===124))r=s>=48&&s<=57
else r=!0
if(!r)break}}q=c.substring(b,n)
if(e){t=a.u
p=a.e
if(p.w===9)p=p.x
o=A.jn(t,p.x)[q]
if(o==null)A.m('No "'+q+'" in "'+A.j_(p)+'"')
d.push(A.cs(t,p,o))}else d.push(q)
return n},
ja(a,b){var t,s=a.u,r=A.hA(a,b),q=b.pop()
if(typeof q=="string")b.push(A.cq(s,q,r))
else{t=A.bc(s,a.e,q)
switch(t.w){case 11:b.push(A.fN(s,t,r,a.n))
break
default:b.push(A.fM(s,t,r))
break}}},
j7(a,b){var t,s,r,q=a.u,p=b.pop(),o=null,n=null
if(typeof p=="number")switch(p){case-1:o=b.pop()
break
case-2:n=b.pop()
break
default:b.push(p)
break}else b.push(p)
t=A.hA(a,b)
p=b.pop()
switch(p){case-3:p=b.pop()
if(o==null)o=q.sEA
if(n==null)n=q.sEA
s=A.bc(q,a.e,p)
r=new A.d7()
r.a=t
r.b=o
r.c=n
b.push(A.hE(q,s,r))
return
case-4:b.push(A.hH(q,b.pop(),t))
return
default:throw A.d(A.cA("Unexpected state under `()`: "+A.n(p)))}},
j9(a,b){var t=b.pop()
if(0===t){b.push(A.cr(a.u,1,"0&"))
return}if(1===t){b.push(A.cr(a.u,4,"1&"))
return}throw A.d(A.cA("Unexpected extended operation "+A.n(t)))},
hA(a,b){var t=b.splice(a.p)
A.hC(a.u,a.e,t)
a.p=b.pop()
return t},
bc(a,b,c){if(typeof c=="string")return A.cq(a,c,a.sEA)
else if(typeof c=="number"){b.toString
return A.jb(a,b,c)}else return c},
hC(a,b,c){var t,s=c.length
for(t=0;t<s;++t)c[t]=A.bc(a,b,c[t])},
jd(a,b,c){var t,s=c.length
for(t=2;t<s;t+=3)c[t]=A.bc(a,b,c[t])},
jb(a,b,c){var t,s,r=b.w
if(r===9){if(c===0)return b.x
t=b.y
s=t.length
if(c<=s)return t[c-1]
c-=s
b=b.x
r=b.w}else if(c===0)return b
if(r!==8)throw A.d(A.cA("Indexed base must be an interface type"))
t=b.y
if(c<=t.length)return t[c-1]
throw A.d(A.cA("Bad index "+c+" for "+b.m(0)))},
i7(a,b,c){var t,s=b.d
if(s==null)s=b.d=new Map()
t=s.get(c)
if(t==null){t=A.J(a,b,null,c,null)
s.set(c,t)}return t},
J(a,b,c,d,e){var t,s,r,q,p,o,n,m,l,k,j
if(b===d)return!0
if(A.bi(d))return!0
t=b.w
if(t===4)return!0
if(A.bi(b))return!1
if(b.w===1)return!0
s=t===13
if(s)if(A.J(a,c[b.x],c,d,e))return!0
r=d.w
q=u.P
if(b===q||b===u.T){if(r===7)return A.J(a,b,c,d.x,e)
return d===q||d===u.T||r===6}if(d===u.K){if(t===7)return A.J(a,b.x,c,d,e)
return t!==6}if(t===7){if(!A.J(a,b.x,c,d,e))return!1
return A.J(a,A.fJ(a,b),c,d,e)}if(t===6)return A.J(a,q,c,d,e)&&A.J(a,b.x,c,d,e)
if(r===7){if(A.J(a,b,c,d.x,e))return!0
return A.J(a,b,c,A.fJ(a,d),e)}if(r===6)return A.J(a,b,c,q,e)||A.J(a,b,c,d.x,e)
if(s)return!1
q=t!==11
if((!q||t===12)&&d===u.Z)return!0
p=t===10
if(p&&d===u.gT)return!0
if(r===12){if(b===u.R)return!0
if(t!==12)return!1
o=b.y
n=d.y
m=o.length
if(m!==n.length)return!1
c=c==null?o:o.concat(c)
e=e==null?n:n.concat(e)
for(l=0;l<m;++l){k=o[l]
j=n[l]
if(!A.J(a,k,c,j,e)||!A.J(a,j,e,k,c))return!1}return A.hW(a,b.x,c,d.x,e)}if(r===11){if(b===u.R)return!0
if(q)return!1
return A.hW(a,b,c,d,e)}if(t===8){if(r!==8)return!1
return A.jL(a,b,c,d,e)}if(p&&r===10)return A.jQ(a,b,c,d,e)
return!1},
hW(a2,a3,a4,a5,a6){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1
if(!A.J(a2,a3.x,a4,a5.x,a6))return!1
t=a3.y
s=a5.y
r=t.a
q=s.a
p=r.length
o=q.length
if(p>o)return!1
n=o-p
m=t.b
l=s.b
k=m.length
j=l.length
if(p+k<o+j)return!1
for(i=0;i<p;++i){h=r[i]
if(!A.J(a2,q[i],a6,h,a4))return!1}for(i=0;i<n;++i){h=m[i]
if(!A.J(a2,q[p+i],a6,h,a4))return!1}for(i=0;i<j;++i){h=m[n+i]
if(!A.J(a2,l[i],a6,h,a4))return!1}g=t.c
f=s.c
e=g.length
d=f.length
for(c=0,b=0;b<d;b+=3){a=f[b]
for(;;){if(c>=e)return!1
a0=g[c]
c+=3
if(a<a0)return!1
a1=g[c-2]
if(a0<a){if(a1)return!1
continue}h=f[b+1]
if(a1&&!h)return!1
h=g[c-1]
if(!A.J(a2,f[b+2],a6,h,a4))return!1
break}}while(c<e){if(g[c+1])return!1
c+=3}return!0},
jL(a,b,c,d,e){var t,s,r,q,p,o=b.x,n=d.x
while(o!==n){t=a.tR[o]
if(t==null)return!1
if(typeof t=="string"){o=t
continue}s=t[n]
if(s==null)return!1
r=s.length
q=r>0?new Array(r):v.typeUniverse.sEA
for(p=0;p<r;++p)q[p]=A.cs(a,b,s[p])
return A.hL(a,q,null,c,d.y,e)}return A.hL(a,b.y,null,c,d.y,e)},
hL(a,b,c,d,e,f){var t,s=b.length
for(t=0;t<s;++t)if(!A.J(a,b[t],d,e[t],f))return!1
return!0},
jQ(a,b,c,d,e){var t,s=b.y,r=d.y,q=s.length
if(q!==r.length)return!1
if(b.x!==d.x)return!1
for(t=0;t<q;++t)if(!A.J(a,s[t],c,r[t],e))return!1
return!0},
bF(a){var t=a.w,s=!0
if(!(a===u.P||a===u.T))if(!A.bi(a))if(t!==6)s=t===7&&A.bF(a.x)
return s},
bi(a){var t=a.w
return t===2||t===3||t===4||t===5||a===u.X},
hK(a,b){var t,s,r=Object.keys(b),q=r.length
for(t=0;t<q;++t){s=r[t]
a[s]=b[s]}},
eW(a){return a>0?new Array(a):v.typeUniverse.sEA},
ak:function ak(a,b){var _=this
_.a=a
_.b=b
_.r=_.f=_.d=_.c=null
_.w=0
_.as=_.Q=_.z=_.y=_.x=null},
d7:function d7(){this.c=this.b=this.a=null},
eU:function eU(a){this.a=a},
d6:function d6(){},
bA:function bA(a){this.a=a},
hD(a,b,c){return 0},
bg:function bg(a,b){var _=this
_.a=a
_.e=_.d=_.c=_.b=null
_.$ti=b},
au:function au(a,b){this.a=a
this.$ti=b},
hq(a,b){return new A.aB(a.h("@<0>").D(b).h("aB<1,2>"))},
aO(a,b,c){return b.h("@<0>").D(c).h("hp<1,2>").a(A.kf(a,new A.aB(b.h("@<0>").D(c).h("aB<1,2>"))))},
C(a,b){return new A.aB(a.h("@<0>").D(b).h("aB<1,2>"))},
hr(a){return new A.ba(a.h("ba<0>"))},
bs(a){return new A.ba(a.h("ba<0>"))},
fL(){var t=Object.create(null)
t["<non-identifier-key>"]=t
delete t["<non-identifier-key>"]
return t},
j5(a,b,c){var t=new A.bb(a,b,c.h("bb<0>"))
t.c=a.e
return t},
iN(a,b){var t=J.av(a.a)
if(new A.b6(t,a.b,a.$ti.h("b6<1>")).l())return t.gt()
return null},
iT(a,b,c){var t=A.hq(b,c)
a.G(0,new A.dV(t,b,c))
return t},
b1(a,b){var t,s=A.hr(b)
for(t=J.av(a);t.l();)s.n(0,b.a(t.gt()))
return s},
dX(a){var t,s
if(A.fY(a))return"{...}"
t=new A.bw("")
try{s={}
B.a.n($.ab,a)
t.a+="{"
s.a=!0
a.G(0,new A.dY(s,t))
t.a+="}"}finally{if(0>=$.ab.length)return A.a($.ab,-1)
$.ab.pop()}s=t.a
return s.charCodeAt(0)==0?s:s},
ba:function ba(a){var _=this
_.a=0
_.f=_.e=_.d=_.c=_.b=null
_.r=0
_.$ti=a},
da:function da(a){this.a=a
this.c=this.b=null},
bb:function bb(a,b,c){var _=this
_.a=a
_.b=b
_.d=_.c=null
_.$ti=c},
dV:function dV(a,b,c){this.a=a
this.b=b
this.c=c},
F:function F(){},
E:function E(){},
dW:function dW(a){this.a=a},
dY:function dY(a,b){this.a=a
this.b=b},
ct:function ct(){},
bu:function bu(){},
cd:function cd(){},
aQ:function aQ(){},
cm:function cm(){},
bB:function bB(){},
jY(a,b){var t,s,r,q=null
try{q=JSON.parse(a)}catch(s){t=A.cx(s)
r=A.hg(String(t))
throw A.d(r)}r=A.eY(q)
return r},
eY(a){var t
if(a==null)return null
if(typeof a!="object")return a
if(!Array.isArray(a))return new A.d8(a,Object.create(null))
for(t=0;t<a.length;++t)a[t]=A.eY(a[t])
return a},
hn(a,b,c){return new A.bZ(a,b)},
jx(a){return a.cW()},
j3(a,b){return new A.eF(a,[],A.kb())},
j4(a,b,c){var t,s=new A.bw(""),r=A.j3(s,b)
r.al(a)
t=s.a
return t.charCodeAt(0)==0?t:t},
d8:function d8(a,b){this.a=a
this.b=b
this.c=null},
d9:function d9(a){this.a=a},
cD:function cD(){},
cF:function cF(){},
bZ:function bZ(a,b){this.a=a
this.b=b},
cT:function cT(a,b){this.a=a
this.b=b},
dR:function dR(){},
dT:function dT(a){this.b=a},
dS:function dS(a){this.a=a},
eG:function eG(){},
eH:function eH(a,b){this.a=a
this.b=b},
eF:function eF(a,b,c){this.c=a
this.a=b
this.b=c},
iL(a){var t=!0
if(typeof a!="number")t=typeof a=="string"
if(t)A.hf(a)},
hf(a){throw A.d(A.iD(a,"object","Expandos are not allowed on strings, numbers, bools, records or null"))},
a1(a,b,c,d){var t,s=c?J.hm(a,d):J.hl(a,d)
if(a!==0&&b!=null)for(t=0;t<s.length;++t)s[t]=b
return s},
bt(a,b,c){var t,s=A.b([],c.h("p<0>"))
for(t=J.av(a);t.l();)B.a.n(s,c.a(t.gt()))
if(b)return s
s.$flags=1
return s},
M(a,b){var t,s
if(Array.isArray(a))return A.b(a.slice(0),b.h("p<0>"))
t=A.b([],b.h("p<0>"))
for(s=J.av(a);s.l();)B.a.n(t,s.gt())
return t},
x(a,b){var t=A.bt(a,!1,b)
t.$flags=3
return t},
hw(a,b,c){var t=J.av(b)
if(!t.l())return a
if(c.length===0){do a+=A.n(t.gt())
while(t.l())}else{a+=A.n(t.gt())
while(t.l())a=a+c+A.n(t.gt())}return a},
fB(a,b){return new A.aY(a+1000*b)},
cH(a){if(typeof a=="number"||A.fS(a)||a==null)return J.aV(a)
if(typeof a=="string")return JSON.stringify(a)
return A.hu(a)},
cA(a){return new A.cz(a)},
u(a,b){return new A.an(!1,null,b,a)},
iD(a,b,c){return new A.an(!0,a,b,c)},
iZ(a,b){return new A.c6(null,null,!0,a,b,"Value not in range")},
aC(a,b,c,d,e){return new A.c6(b,c,!0,a,d,"Invalid value")},
fI(a,b,c){if(0>a||a>c)throw A.d(A.aC(a,0,c,"start",null))
if(b!=null){if(a>b||b>c)throw A.d(A.aC(b,a,c,"end",null))
return b}return c},
e2(a,b){if(a<0)throw A.d(A.aC(a,0,null,b,null))
return a},
dO(a,b,c,d,e){return new A.bT(b,!0,a,e,"Index out of range")},
d4(a){return new A.ce(a)},
hy(a){return new A.d2(a)},
aD(a){return new A.c9(a)},
a_(a){return new A.cE(a)},
hg(a){return new A.cK(a)},
hk(a,b){if(a<=0)return new A.bL(b.h("bL<0>"))
if(!b.h("0(e)").b(A.i4()))throw A.d(A.u("Generator must be supplied or element type must allow integers","generator"))
return new A.cf(a,A.i4(),b.h("cf<0>"))},
iO(a,b,c){var t,s
if(A.fY(a)){if(b==="("&&c===")")return"(...)"
return b+"..."+c}t=A.b([],u.s)
B.a.n($.ab,a)
try{A.jU(a,t)}finally{if(0>=$.ab.length)return A.a($.ab,-1)
$.ab.pop()}s=A.hw(b,u.hf.a(t),", ")+c
return s.charCodeAt(0)==0?s:s},
fE(a,b,c){var t,s
if(A.fY(a))return b+"..."+c
t=new A.bw(b)
B.a.n($.ab,a)
try{s=t
s.a=A.hw(s.a,a,", ")}finally{if(0>=$.ab.length)return A.a($.ab,-1)
$.ab.pop()}t.a+=c
s=t.a
return s.charCodeAt(0)==0?s:s},
j2(a){return A.t(a)},
jU(a,b){var t,s,r,q,p,o,n,m=a.gv(a),l=0,k=0
for(;;){if(!(l<80||k<3))break
if(!m.l())return
t=A.n(m.gt())
B.a.n(b,t)
l+=t.length+2;++k}if(!m.l()){if(k<=5)return
if(0>=b.length)return A.a(b,-1)
s=b.pop()
if(0>=b.length)return A.a(b,-1)
r=b.pop()}else{q=m.gt();++k
if(!m.l()){if(k<=4){B.a.n(b,A.n(q))
return}s=A.n(q)
if(0>=b.length)return A.a(b,-1)
r=b.pop()
l+=s.length+2}else{p=m.gt();++k
for(;m.l();q=p,p=o){o=m.gt();++k
if(k>100){for(;;){if(!(l>75&&k>3))break
if(0>=b.length)return A.a(b,-1)
l-=b.pop().length+2;--k}B.a.n(b,"...")
return}}r=A.n(q)
s=A.n(p)
l+=s.length+r.length+4}}if(k>b.length+2){l+=5
n="..."}else n=null
for(;;){if(!(l>80&&b.length>3))break
if(0>=b.length)return A.a(b,-1)
l-=b.pop().length+2
if(n==null){l+=5
n="..."}}if(n!=null)B.a.n(b,n)
B.a.n(b,r)
B.a.n(b,s)},
fH(a,b,c,d){var t
if(B.p===c){t=J.ad(a)
b=J.ad(b)
return A.fK(A.aR(A.aR($.fy(),t),b))}if(B.p===d){t=J.ad(a)
b=J.ad(b)
c=J.ad(c)
return A.fK(A.aR(A.aR(A.aR($.fy(),t),b),c))}t=J.ad(a)
b=J.ad(b)
c=J.ad(c)
d=J.ad(d)
d=A.fK(A.aR(A.aR(A.aR(A.aR($.fy(),t),b),c),d))
return d},
aY:function aY(a){this.a=a},
eC:function eC(){},
B:function B(){},
cz:function cz(a){this.a=a},
cc:function cc(){},
an:function an(a,b,c,d){var _=this
_.a=a
_.b=b
_.c=c
_.d=d},
c6:function c6(a,b,c,d,e,f){var _=this
_.e=a
_.f=b
_.a=c
_.b=d
_.c=e
_.d=f},
bT:function bT(a,b,c,d,e){var _=this
_.f=a
_.a=b
_.b=c
_.c=d
_.d=e},
ce:function ce(a){this.a=a},
d2:function d2(a){this.a=a},
c9:function c9(a){this.a=a},
cE:function cE(a){this.a=a},
cU:function cU(){},
c8:function c8(){},
eD:function eD(a){this.a=a},
cK:function cK(a){this.a=a},
h:function h(){},
cf:function cf(a,b,c){this.a=a
this.b=b
this.$ti=c},
w:function w(a,b,c){this.a=a
this.b=b
this.$ti=c},
c4:function c4(){},
A:function A(){},
e7:function e7(){this.b=this.a=0},
bw:function bw(a){this.a=a},
cJ:function cJ(a,b,c){this.a=a
this.b=b
this.$ti=c},
aw(a){var t,s,r,q,p,o,n,m,l,k,j,i,h=A.he(a),g=h.a,f=h.b,e=h.c
if(g===0){if(e===0)t=$.ac()
else t=new Float64Array(e)
return new A.o(0,t)}if(e===0)s=$.ac()
else s=new Float64Array(e)
for(t=a.length,r=s.length,q=s.$flags|0,p=0;p<t;++p){o=a[p]
n=o.a/g/f
for(m=o.b,l=m.length,k=0;k<e;++k){if(!(k<r))return A.a(s,k)
j=s[k]
if(!(k<l))return A.a(m,k)
i=m[k]
q&2&&A.q(s)
s[k]=j+n*i}}return new A.o(g*f,s)},
a5(a){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f=A.he(a),e=f.a,d=f.b,c=f.c
if(e===0)throw A.d(A.aD("A zero vector has no direction."))
t=u.n
s=A.b([],t)
for(r=a.length,q=0;p=a.length,q<p;a.length===r||(0,A.l)(a),++q)s.push(a[q].a/e/d)
r=c===0
if(r)o=$.ac()
else o=new Float64Array(c)
for(n=o.length,m=s.length,l=o.$flags|0,k=0;k<p;++k)for(j=0;j<c;++j){if(!(j<n))return A.a(o,j)
i=o[j]
if(!(k<m))return A.a(s,k)
h=s[k]
g=a[k].b
if(!(j<g.length))return A.a(g,j)
g=g[j]
l&2&&A.q(o)
o[j]=i+h*g}p=A.b([],u.W)
for(k=0;k<a.length;++k){if(!(k<s.length))return A.a(s,k)
m=s[k]
if(r)l=$.ac()
else{l=A.b([],t)
for(j=0;j<c;++j){if(!(k<a.length))return A.a(a,k)
i=a[k].b
if(!(j<i.length))return A.a(i,j)
i=i[j]
if(!(k<s.length))return A.a(s,k)
h=s[k]
if(!(j<n))return A.a(o,j)
l.push((i-h*o[j])/d/e)}l=new Float64Array(A.R(l))}p.push(new A.o(m,l))}return p},
he(a){var t,s,r,q,p,o,n,m
if(a.length===0)return B.aa
t=B.a.gaL(a).b.length
for(s=a.length,r=0,q=0;q<s;++q){p=a[q]
if(p.b.length!==t)throw A.d(A.u("Dual components need one local dimension.",null))
o=p.a
if(!isFinite(o))throw A.d(A.aD("A geometric vector must have finite coordinates."))
r=Math.max(r,Math.abs(o))}if(r===0)return new A.be(0,0,t)
for(n=0,q=0;q<s;++q){m=a[q].a/r
n+=m*m}return new A.be(r,Math.sqrt(n),t)},
o:function o(a,b){this.a=a
this.b=b},
V(a){var t,s,r,q,p,o
for(t=a.length,s=0,r=1,q=0;q<t;++q){p=Math.abs(a[q])
if(!isFinite(p))return p
if(p===0)continue
if(s<p){o=s/p
r=1+r*o*o
s=p}else{o=p/s
r+=o*o}}return s===0?0:s*Math.sqrt(r)},
bE(a,b){var t,s,r,q,p
for(t=a.length,s=b.length,r=0,q=0;q<t;++q){p=a[q]
if(!(q<s))return A.a(b,q)
r+=p*b[q]}return r},
dg(a,b,c,d,e,f){var t,s,r,q,p,o,n,m,l,k,j,i
if(f!=null)return A.jW(a,b,c,d,e,f)
t=a.a
s=new Float64Array(t)
r=a.b
q=new Float64Array(r)
p=new Float64Array(r)
a.a1(e,s)
for(o=b.length,n=0;n<t;++n){m=s[n]
if(!(n<o))return A.a(b,n)
l=b[n]
if(!(n<t))return A.a(s,n)
s[n]=m+l}a.Y(s,q)
a.Y(b,p)
for(t=c.length,o=e.length,k=0;k<r;++k){m=q[k]
if(!(k<t))return A.a(c,k)
l=c[k]
if(!(k<o))return A.a(e,k)
j=e[k]
if(!(k<r))return A.a(q,k)
q[k]=m+d*l*j}i=A.V(p)
return i===0?A.V(q):A.V(q)/i},
jW(a3,a4,a5,a6,a7,a8){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b=a3.a,a=new Float64Array(b),a0=a3.b,a1=new Float64Array(a0),a2=new Float64Array(a0)
for(t=a4.length,s=a3.c,r=s.length,q=a3.e,p=q.length,o=a3.d,n=o.length,m=a7.length,l=0;l<b;l=j){a8.$0()
if(!(l<r))return A.a(s,l)
k=s[l]
j=l+1
if(!(j<r))return A.a(s,j)
i=0
for(;k<s[j];++k){a8.$0()
if(!(k>=0&&k<p))return A.a(q,k)
h=q[k]
if(!(k<n))return A.a(o,k)
g=o[k]
if(!(g>=0&&g<m))return A.a(a7,g)
i+=h*a7[g]}if(!(l<t))return A.a(a4,l)
h=a4[l]
if(!(l<b))return A.a(a,l)
a[l]=i+h}for(l=0;l<b;l=j){a8.$0()
if(!(l<r))return A.a(s,l)
k=s[l]
j=l+1
if(!(j<r))return A.a(s,j)
for(;k<s[j];++k){a8.$0()
if(!(k>=0&&k<n))return A.a(o,k)
f=o[k]
if(!(k<p))return A.a(q,k)
i=q[k]
if(!(f>=0&&f<a0))return A.a(a1,f)
h=a1[f]
g=a[l]
if(!(f<a0))return A.a(a1,f)
a1[f]=h+i*g
if(!(f<a0))return A.a(a2,f)
g=a2[f]
if(!(l<t))return A.a(a4,l)
h=a4[l]
if(!(f<a0))return A.a(a2,f)
a2[f]=g+i*h}}for(b=a5.length,e=0;e<a0;++e){a8.$0()
t=a1[e]
if(!(e<b))return A.a(a5,e)
s=a5[e]
if(!(e<m))return A.a(a7,e)
r=a7[e]
if(!(e<a0))return A.a(a1,e)
a1[e]=t+a6*s*r}d=A.V(a2)
c=A.V(a1)
if(!isFinite(d)||!isFinite(c))return 1/0
return d===0?c:c/d},
kw(b9,c0,c1,c2,c3,c4,c5){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1,a2,a3,a4,a5,a6,a7,a8,a9,b0,b1,b2,b3,b4,b5,b6=b9.a,b7=b9.b,b8=c0.length
if(b8!==b7||c4<=0||!isFinite(c4))throw A.d(A.u("Invalid nullspace projection arguments.",null))
if(b6===0||b7===0)return new A.b_(B.e,new Float64Array(A.R(c0)))
t=b9.e
s=A.V(t)*A.V(c0)
if(!isFinite(s))return new A.b_(B.c,new Float64Array(b7))
r=new A.fj(b6,b9,s,c4)
q=c5.$0()
if(q==null?!1:q)return r.$3(new Float64Array(A.R(c0)),0,B.l)
if(b7<=c1&&b6*b7<=c2){b8=b7*b6
p=new Float64Array(b8)
for(q=b9.c,o=q.length,n=b9.d,m=n.length,l=t.length,k=0;k<b6;k=i){if(!(k<o))return A.a(q,k)
j=q[k]
i=k+1
if(!(i<o))return A.a(q,i)
for(;j<q[i];++j){if(!(j>=0&&j<m))return A.a(n,j)
h=n[j]*b6+k
if(!(h>=0&&h<b8))return A.a(p,h)
g=p[h]
if(!(j<l))return A.a(t,j)
f=t[j]
if(!(h<b8))return A.a(p,h)
p[h]=g+f}}e=A.fQ(p,b7,b6,null,c4,c5,c3)
b8=e.c
if(b8||e.e||!e.d){t=new Float64Array(A.R(c0))
if(b8)b8=B.l
else b8=e.e?B.k:B.c
return r.$3(t,e.a,b8)}d=new Float64Array(A.R(c0))
c=new A.fk(d,b7,p,b6)
for(b8=e.a,j=0;j<b8;++j)c.$1(j)
B.d.a0(d,0,b8,0)
for(j=b8-1;j>=0;--j)c.$1(j)
return r.$4(d,b8,B.e,b8)}b=new Float64Array(b6)
b9.a1(c0,b)
a=A.V(b)
if(a<=c4*s)return r.$3(new Float64Array(A.R(c0)),0,B.e)
a0=new Float64Array(b6)
a1=new Float64Array(A.R(b))
a2=new Float64Array(b6)
a3=new Float64Array(b6)
a4=new Float64Array(b6)
a5=new Float64Array(b7)
a6=new Float64Array(b6)
for(q=a1.length,o=b9.c,n=o.length,m=t.length,k=0;k<b6;k=i){if(!(k<n))return A.a(o,k)
j=o[k]
i=k+1
if(!(i<n))return A.a(o,i)
a7=0
for(;j<o[i];++j){if(!(j>=0&&j<m))return A.a(t,j)
l=t[j]
a7+=l*l}l=a7===0?1:a7
if(!(k<b6))return A.a(a6,k)
a6[k]=l
if(!(k<q))return A.a(a1,k)
l=a1[k]
h=a6[k]
if(!(k<b6))return A.a(a2,k)
a2[k]=l/h
h=a2[k]
if(!(k<b6))return A.a(a3,k)
a3[k]=h}a8=A.bE(a1,a2)
t=c4*a
b0=0
for(;;){if(!(b0<c3)){a9=B.k
break}o=c5.$0()
if(o==null?!1:o){a9=B.l
break}b9.Y(a3,a5)
b9.a1(a5,a4)
b1=A.bE(a3,a4)
if(!isFinite(b1)||b1<=0||!isFinite(a8)){a9=B.c
break}b2=a8/b1
for(o=a1.$flags|0,k=0;k<b6;++k){n=a0[k]
m=a3[k]
if(!(k<b6))return A.a(a0,k)
a0[k]=n+b2*m
if(!(k<q))return A.a(a1,k)
m=a1[k]
n=a4[k]
o&2&&A.q(a1)
a1[k]=m-b2*n}if(A.V(a1)<=t){++b0
a9=B.e
break}for(k=0;k<b6;++k){if(!(k<q))return A.a(a1,k)
o=a1[k]
n=a6[k]
if(!(k<b6))return A.a(a2,k)
a2[k]=o/n}b3=A.bE(a1,a2)
b4=b3/a8
for(k=0;k<b6;++k){o=a2[k]
n=a3[k]
if(!(k<b6))return A.a(a3,k)
a3[k]=o+b4*n}++b0
a8=b3}b9.Y(a0,a5)
d=new Float64Array(b7)
for(b5=0;b5<b7;++b5){if(!(b5<b8))return A.a(c0,b5)
t=c0[b5]
q=a5[b5]
if(!(b5<b7))return A.a(d,b5)
d[b5]=t-q}return r.$3(d,b0,a9)},
i5(a,b,c,d,e){var t,s,r,q,p,o=null,n=A.fQ(new Float64Array(A.R(a)),b,c,o,d,e,o)
if(n.c||!n.d)return o
t=n.a
s=n.b
r=u.S
q=A.W(s).h("F.E")
p=A.x(A.cb(s,0,A.di(t,"count",r),q),r)
A.x(A.cb(s,t,o,q),r)
return new A.dK(t,p)},
fQ(c0,c1,c2,c3,c4,c5,c6){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1,a2,a3,a4,a5,a6,a7,a8,a9,b0,b1,b2,b3,b4,b5,b6,b7,b8={},b9=J.aL(c2,u.S)
for(t=0;t<c2;++t)b9[t]=t
s=new Int32Array(A.R(b9))
r=new Float64Array(c2)
q=new Float64Array(c2)
b8.a=b8.b=b8.c=b8.d=0
p=new A.f3(b8,s)
o=new A.f2(b8,c1,c0,c2)
n=c5.$0()
if(n==null?!1:n)return p.$1$cancelled(!0)
n=c6!=null
if(n&&c6<=0&&c1>0&&c2>0)return p.$1$iterationLimit(!0)
for(m=0;m<c2;++m){l=c5.$0()
if(l==null?!1:l)return p.$1$cancelled(!0)
k=o.$2(0,m)
if(!isFinite(k))return p.$1$finite(!1)
if(!(m<c2))return A.a(q,m)
q[m]=k
if(!(m<c2))return A.a(r,m)
r[m]=k}for(l=Math.min(c1,c2),j=c0.length,i=s.length,h=s.$flags|0,g=c0.$flags|0,f=0,e=0;e<l;e=a0){d=c5.$0()
if(d==null?!1:d)return p.$1$cancelled(!0)
if(n&&e>=c6)return p.$1$iterationLimit(!0)
for(m=e,c=m,b=-1;m<c2;++m){k=r[m]
if(k>b){b=k
c=m}}d=e===0
a=!d
if(a)b=o.$2(e,c)
if(!isFinite(b))return p.$1$finite(!1)
if(d)f=b*c4
if(a)d=b<=f||b===0
else d=!1
if(d)for(m=e;m<c2;++m){d=c5.$0()
if(d==null?!1:d)return p.$1$cancelled(!0)
k=o.$2(e,m)
if(!isFinite(k))return p.$1$finite(!1)
if(!(m<c2))return A.a(q,m)
q[m]=k
if(!(m<c2))return A.a(r,m)
r[m]=k
if(k>b){b=k
c=m}}if(b<=f||b===0)break
if(c!==e){for(a0=0;a0<c1;++a0){a1=a0*c2
d=a1+e
if(!(d<j))return A.a(c0,d)
a2=c0[d]
a=a1+c
if(!(a>=0&&a<j))return A.a(c0,a)
a3=c0[a]
g&2&&A.q(c0)
c0[d]=a3
c0[a]=a2}if(!(e<i))return A.a(s,e)
a1=s[e]
if(!(c>=0&&c<i))return A.a(s,c)
d=s[c]
h&2&&A.q(s)
s[e]=d
s[c]=a1
if(!(e<c2))return A.a(r,e)
k=r[e]
if(!(e<c2))return A.a(q,e)
a4=q[e]
if(!(c<c2))return A.a(r,c)
r[e]=r[c]
if(!(c<c2))return A.a(q,c)
q[e]=q[c]
r[c]=k
q[c]=a4}d=e*c2
a=d+e
if(!(a<j))return A.a(c0,a)
a5=c0[a]
a6=a5>=0?-b:b
a7=a5-a6
a8=(a6-a5)/a6
c0.$flags&2&&A.q(c0)
c0[a]=a6
for(a0=e+1,a9=a0;a9<c1;++a9){a=a9*c2+e
if(!(a<j))return A.a(c0,a)
c0[a]=c0[a]/a7}for(m=a0;m<c2;++m){a=d+m
if(!(a<j))return A.a(c0,a)
b0=c0[a]
for(a9=a0,b1=b0;a9<c1;++a9){a3=a9*c2
b2=a3+e
if(!(b2<j))return A.a(c0,b2)
b2=c0[b2]
a3+=m
if(!(a3<j))return A.a(c0,a3)
b1+=b2*c0[a3]}b1*=a8
c0.$flags&2&&A.q(c0)
c0[a]=b0-b1
for(a9=a0;a9<c1;++a9){a3=a9*c2
b2=a3+m
if(!(b2<j))return A.a(c0,b2)
b3=c0[b2]
a3+=e
if(!(a3<j))return A.a(c0,a3)
c0[b2]=b3-c0[a3]*b1}b4=r[m]
if(b4!==0){b5=Math.abs(c0[a])/b4
b6=Math.max(0,(1-b5)*(1+b5))
b7=b4/q[m]
if(!isFinite(b6)||b6*b7*b7<=14901161193847656e-24){k=o.$2(a0,m)
if(!isFinite(k))return p.$1$finite(!1)
if(!(m<c2))return A.a(q,m)
q[m]=k
if(!(m<c2))return A.a(r,m)
r[m]=k}else{a=Math.sqrt(b6)
if(!(m<c2))return A.a(r,m)
r[m]=b4*a;++b8.b}}}if(c3!=null){d=c3.length
if(!(e<d))return A.a(c3,e)
b0=c3[e]
for(a9=a0,b1=b0;a9<c1;++a9){a=a9*c2+e
if(!(a<j))return A.a(c0,a)
a=c0[a]
if(!(a9<d))return A.a(c3,a9)
b1+=a*c3[a9]}b1*=a8
c3.$flags&2&&A.q(c3)
c3[e]=b0-b1
for(a9=a0;a9<c1;++a9){if(!(a9<d))return A.a(c3,a9)
a=c3[a9]
a3=a9*c2+e
if(!(a3<j))return A.a(c0,a3)
c3[a9]=a-c0[a3]*b1}}++b8.a}return p.$0()},
i1(a,b,c,a0,a1){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d=new Float64Array(A.R(a0))
for(t=a.b,s=d.length,r=b.length,q=a1.a,p=a.r,o=p.length,n=a.w,m=n.length,l=0;l<t;++l){k=q.$0()
if(k==null?!1:k)A.m(B.b)
if(!(l<o))return A.a(p,l)
j=p[l]
if(!(l<m))return A.a(n,l)
i=n[l]
for(h=1;h<j.length;++h){k=++a1.b
if(k>=256){a1.b=0
k=q.$0()
if(k==null?!1:k)A.m(B.b)}if(!(h<j.length))return A.a(j,h)
k=j[h]
if(!(k>=0&&k<s))return A.a(d,k)
g=d[k]
f=i+h
if(!(f>=0&&f<r))return A.a(b,f)
f=b[f]
if(!(l<s))return A.a(d,l)
e=d[l]
d.$flags&2&&A.q(d)
d[k]=g-f*e
k=j[h]
if(!(k>=0&&k<s))return A.a(d,k)
if(!isFinite(d[k]))throw A.d(B.q)}}for(k=c.length,l=0;l<t;++l){g=++a1.b
if(g>=256){a1.b=0
g=q.$0()
if(g==null?!1:g)A.m(B.b)}if(!(l<s))return A.a(d,l)
g=d[l]
if(!(l<k))return A.a(c,l)
f=c[l]
d.$flags&2&&A.q(d)
d[l]=g/f
if(!isFinite(d[l]))throw A.d(B.q)}for(l=t-1;l>=0;--l){t=q.$0()
if(t==null?!1:t)A.m(B.b)
if(!(l<o))return A.a(p,l)
j=p[l]
if(!(l<m))return A.a(n,l)
i=n[l]
for(h=1;h<j.length;++h){t=++a1.b
if(t>=256){a1.b=0
t=q.$0()
if(t==null?!1:t)A.m(B.b)}if(!(l<s))return A.a(d,l)
t=d[l]
k=i+h
if(!(k>=0&&k<r))return A.a(b,k)
k=b[k]
if(!(h<j.length))return A.a(j,h)
g=j[h]
if(!(g>=0&&g<s))return A.a(d,g)
g=d[g]
d.$flags&2&&A.q(d)
d[l]=t-k*g}if(!(l<s))return A.a(d,l)
if(!isFinite(d[l]))throw A.d(B.q)}return d},
k2(a5,a6,a7,a8,a9,b0,b1){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1,a2,a3=a6.b,a4=new Float64Array(a3)
for(t=a6.a,s=a6.f,r=a6.d,q=r.length,p=s.length,o=a5.e,n=o.length,m=b1.a,l=a7.length,k=b0.length,j=a6.c,i=j.length,h=0;h<t;h=e){g=m.$0()
if(g==null?!1:g)A.m(B.b)
if(!(h<i))return A.a(j,h)
f=j[h]
e=h+1
if(!(e<i))return A.a(j,e)
d=j[e]
for(c=f,b=0;c<d;++c){g=++b1.b
if(g>=256){b1.b=0
g=m.$0()
if(g==null?!1:g)A.m(B.b)}if(!(c>=0&&c<n))return A.a(o,c)
g=o[c]
if(!(c<q))return A.a(r,c)
a=r[c]
if(!(a>=0&&a<k))return A.a(b0,a)
b+=g*b0[a]}if(!(h<l))return A.a(a7,h)
b+=a7[h]
if(!isFinite(b))throw A.d(B.q)
for(c=f;c<d;++c){g=++b1.b
if(g>=256){b1.b=0
g=m.$0()
if(g==null?!1:g)A.m(B.b)}if(!(c>=0&&c<q))return A.a(r,c)
g=r[c]
if(!(g>=0&&g<p))return A.a(s,g)
g=s[g]
if(!(g>=0&&g<a3))return A.a(a4,g)
a=a4[g]
if(!(c<n))return A.a(o,c)
a0=o[c]
if(!(g<a3))return A.a(a4,g)
a4[g]=a-a0*b}}for(t=a6.e,s=t.length,r=a8.length,a1=0;a1<a3;++a1){q=++b1.b
if(q>=256){b1.b=0
q=m.$0()
if(q==null?!1:q)A.m(B.b)}if(!(a1<s))return A.a(t,a1)
a2=t[a1]
q=a4[a1]
if(!(a2>=0&&a2<r))return A.a(a8,a2)
p=a8[a2]
if(!(a2<k))return A.a(b0,a2)
o=b0[a2]
if(!(a1<a3))return A.a(a4,a1)
a4[a1]=q-a9*p*o
if(!isFinite(a4[a1]))throw A.d(B.q)}return a4},
e4:function e4(a,b,c,d,e){var _=this
_.a=a
_.b=b
_.c=c
_.d=d
_.e=e},
ao:function ao(a,b){this.a=a
this.b=b},
L:function L(a,b,c,d){var _=this
_.a=a
_.b=b
_.c=c
_.d=d},
cG:function cG(){},
cZ:function cZ(){},
cy:function cy(){},
dK:function dK(a,b){this.a=a
this.b=b},
b_:function b_(a,b){this.a=a
this.b=b},
fj:function fj(a,b,c,d){var _=this
_.a=a
_.b=b
_.c=c
_.d=d},
fk:function fk(a,b,c,d){var _=this
_.a=a
_.b=b
_.c=c
_.d=d},
cl:function cl(a,b,c,d,e,f,g,h){var _=this
_.a=a
_.b=b
_.c=c
_.d=d
_.e=e
_.f=f
_.r=g
_.w=h},
f3:function f3(a,b){this.a=a
this.b=b},
f2:function f2(a,b,c,d){var _=this
_.a=a
_.b=b
_.c=c
_.d=d},
d_:function d_(){},
e5:function e5(a,b){this.a=a
this.b=b},
e6:function e6(a,b,c){this.a=a
this.b=b
this.c=c},
eT:function eT(a){this.a=a
this.b=0},
eS:function eS(a,b){var _=this
_.a=a
_.b=b
_.e=_.d=_.c=$},
df:function df(){},
co:function co(a,b,c,d,e,f,g,h,i,j,k,l,m){var _=this
_.e=a
_.f=b
_.r=c
_.w=d
_.x=e
_.y=f
_.z=g
_.Q=h
_.as=i
_.a=j
_.b=k
_.c=l
_.d=m},
cn:function cn(a,b,c,d,e,f,g,h,i){var _=this
_.e=a
_.f=b
_.r=c
_.w=d
_.x=e
_.a=f
_.b=g
_.c=h
_.d=i},
bz:function bz(){},
de:function de(a){this.a=a
this.b=0},
dc:function dc(){},
dd:function dd(){},
aH(a,b){var t,s,r=A.b([],u.W)
for(t=0;t<3;++t){if(!(t<a.length))return A.a(a,t)
s=a[t]
if(!(t<b.length))return A.a(b,t)
r.push(s.q(0,b[t]))}return r},
hR(a,b){var t,s
if(0>=a.length)return A.a(a,0)
t=a[0]
if(0>=b.length)return A.a(b,0)
t=t.k(0,b[0])
if(1>=a.length)return A.a(a,1)
s=a[1]
if(1>=b.length)return A.a(b,1)
s=t.j(0,s.k(0,b[1]))
if(2>=a.length)return A.a(a,2)
t=a[2]
if(2>=b.length)return A.a(b,2)
return s.j(0,t.k(0,b[2]))},
jz(a,b){var t
if(0>=a.length)return A.a(a,0)
t=a[0].k(0,b.a)
if(1>=a.length)return A.a(a,1)
t=t.j(0,a[1].k(0,b.b))
if(2>=a.length)return A.a(a,2)
return t.j(0,a[2].k(0,b.c))},
hQ(a,b){var t,s,r,q
if(1>=a.length)return A.a(a,1)
t=a[1]
if(2>=b.length)return A.a(b,2)
t=t.k(0,b[2])
if(2>=a.length)return A.a(a,2)
s=a[2]
if(1>=b.length)return A.a(b,1)
s=t.q(0,s.k(0,b[1]))
if(2>=a.length)return A.a(a,2)
t=a[2]
if(0>=b.length)return A.a(b,0)
t=t.k(0,b[0])
if(0>=a.length)return A.a(a,0)
r=a[0]
if(2>=b.length)return A.a(b,2)
r=t.q(0,r.k(0,b[2]))
if(0>=a.length)return A.a(a,0)
t=a[0]
if(1>=b.length)return A.a(b,1)
t=t.k(0,b[1])
if(1>=a.length)return A.a(a,1)
q=a[1]
if(0>=b.length)return A.a(b,0)
return A.b([s,r,t.q(0,q.k(0,b[0]))],u.W)},
b5:function b5(a,b,c){this.a=a
this.b=b
this.c=c},
bQ:function bQ(a){this.a=a},
dN:function dN(a){this.a=a},
bN:function bN(a,b){this.a=a
this.b=b},
bP:function bP(a,b){this.a=a
this.b=b},
dx:function dx(a,b){this.c=a
this.d=b},
dA:function dA(){},
dB:function dB(){},
dE:function dE(a){this.a=a},
dC:function dC(){},
dD:function dD(){},
dz:function dz(a){this.a=a},
dy:function dy(a,b){this.a=a
this.b=b},
aK(a,b,c,d,e,f,g){var t=u.i,s=A.x(g,t),r=d==null,q=r?new A.cI(g.length):d,p=A.x(c==null?A.a1(g.length,-1/0,!1,t):c,t),o=A.x(f==null?A.a1(g.length,1/0,!1,t):f,t)
if(e==null){r=r?null:d.a
r=A.a1(r==null?g.length:r,1,!1,t)}else r=e
q=new A.ay(b,s,a,p,o,A.x(r,t),q)
q.bN(a,b,c,d,e,f,g)
return q},
iM(a,b,c,d,e,f,g,h){var t=A.x(c,u.N),s=h==null?A.a1(d,g,!1,u.i):h,r=u.i
s=A.x(s,r)
t=new A.a8(b,t,d,a,s,A.x(f==null?A.a1(d,e,!1,r):f,r))
t.b2(a,b,c,d,e,f,g,h)
return t},
hi(a,b,c,d,e){return A.d5(a,b,c,d,1,null,e,null)},
d5(a,b,c,d,e,f,g,h){var t,s=new A.ea(b,d,a),r=A.x(c,u.N),q=u.i,p=A.a1(d,g,!1,q)
p=A.x(p,q)
t=A.a1(d,e,!1,q)
r=new A.b7(a,b,r,d,s,p,A.x(t,q))
r.b2(s,b,c,d,e,f,g,h)
return r},
hT(a,a0,a1,a2,a3,a4,a5,a6){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b=a4==null
if(b)t=0
else t=a5==null?B.a.ab(a2,0,new A.f1(),u.S):a5
s=A.b([],u.h)
for(b=!b,r=u.S,q=t===0,p=u.W,o=a6==null,n=0,m=0;m<a2.length;++m){if(o)l=null
else{if(!(m<a6.length))return A.a(a6,m)
k=a6[m]
l=k}if(l==null)l=n
k=A.b([],p)
j=l<0
i=0
for(;;){if(!(m<a2.length))return A.a(a2,m)
h=a2[m]
if(!(i<h.length))break
if(!b||j){h=h[i]
if(q)g=$.ac()
else g=new Float64Array(t)
k.push(new A.o(h,g))}else{h=h[i]
g=l+i
if(g<0||g>=t){A.a1(t,0,!1,r)
A.m(new A.bT(t,!0,g,null,"Index out of range"))}f=new Float64Array(t)
if(!(g>=0&&g<t))return A.a(f,g)
f[g]=1
k.push(new A.o(h,f))}++i}B.a.n(s,k)
if(!(m<a2.length))return A.a(a2,m)
n+=a2[m].length}e=a1.$1(s)
b=e.length
if(b!==a0)throw A.d(A.aD("Residual "+a+" returned "+b+" components; expected "+a0+"."))
for(r=a2.length,q=a3.$flags|0,d=0;d<a0;++d){if(!(d<b))return A.a(e,d)
p=e[d]
q&2&&A.q(a3)
if(!(d<a3.length))return A.a(a3,d)
a3[d]=p.a
if(a4==null)continue
if(e[d].b.length!==t)throw A.d(A.aD("Residual "+a+" returned a mismatched Dual dimension."))
for(p=a4.length,n=0,m=0;m<r;++m){if(o)l=null
else{if(!(m<a6.length))return A.a(a6,m)
k=a6[m]
l=k}if(l==null)l=n
k=a2[m]
n+=k.length
if(l<0)continue
for(i=0;j=k.length,i<j;++i){if(!(m<p))return A.a(a4,m)
h=a4[m]
j=d*j+i
g=e[d].b
c=l+i
if(!(c<g.length))return A.a(g,c)
c=g[c]
h.$flags&2&&A.q(h)
if(!(j<h.length))return A.a(h,j)
h[j]=c}}}},
jv(a){u.Y.a(a)
return A.aK(a.c,a.a,a.d,a.r,a.f,a.e,a.b)},
ju(a){u.y.a(a)
if(a instanceof A.b7)return a
return A.iM(a.d,a.a,a.b,a.c,1,a.f,1e-8,a.e)},
hc(a){var t=u.N,s=u.S,r=A.b([],u.ai),q=a.a,p=A.D(q),o=a.b,n=A.D(o)
r=new A.dm(A.x(new A.a2(q,p.h("@(1)").a(A.kB()),p.h("a2<1,@>")),u.Y),A.x(new A.a2(o,n.h("@(1)").a(A.kA()),n.h("a2<1,@>")),u.y),A.C(t,s),A.C(t,s),A.C(s,u.f),A.C(s,s),r)
r.bM(a)
return r},
fC(a,b,c,d){var t=u.i,s=A.x(c,t)
t=new A.bO(b,s,d,A.x(a==null?A.a1(c.length,1,!1,t):a,t))
t.bO(a,b,c,d)
return t},
hj(a,b){var t=u.S
t=new A.cO(a,A.bs(t),A.C(t,u.M))
t.bP(a,b)
return t},
k1(a,b){var t,s,r,q,p,o,n=u.z
n=A.C(n,n)
for(t=a.a,s=t.length,r=u.i,q=0;q<s;++q){p=t[q]
if(!(q<b.length))return A.a(b,q)
o=A.bt(b[q],!1,r)
o.$flags=3
n.p(0,p.a,o)}return A.fA(n,u.N,u.H)},
eZ(a){var t,s,r=A.b([],u.w)
for(t=a.length,s=0;s<a.length;a.length===t||(0,A.l)(a),++s)r.push(new Float64Array(A.R(a[s])))
return r},
i0(a,b){var t,s,r=a.length,q=b.length
if(r!==q)return!1
for(t=0;t<r;++t){s=a[t]
if(!(t<q))return A.a(b,t)
if(s!==b[t])return!1}return!0},
jX(a,b,c){},
cL:function cL(){},
dF:function dF(){},
cI:function cI(a){this.a=a},
ay:function ay(a,b,c,d,e,f,g){var _=this
_.a=a
_.b=b
_.c=c
_.d=d
_.e=e
_.f=f
_.r=g},
dG:function dG(){},
a8:function a8(a,b,c,d,e,f){var _=this
_.a=a
_.b=b
_.c=c
_.d=d
_.e=e
_.f=f},
dL:function dL(){},
dM:function dM(){},
b7:function b7(a,b,c,d,e,f,g){var _=this
_.r=a
_.a=b
_.b=c
_.c=d
_.d=e
_.e=f
_.f=g},
ea:function ea(a,b,c){this.a=a
this.b=b
this.c=c},
f1:function f1(){},
cM:function cM(a,b){this.a=a
this.b=b},
dm:function dm(a,b,c,d,e,f,g){var _=this
_.a=a
_.b=b
_.c=c
_.d=d
_.e=e
_.f=f
_.r=g},
du:function du(a){this.a=a},
dn:function dn(a){this.a=a},
dp:function dp(){},
dq:function dq(a){this.a=a},
dr:function dr(){},
ds:function ds(){},
dt:function dt(){},
dv:function dv(){},
az:function az(a,b){this.a=a
this.b=b},
bR:function bR(a,b,c,d,e,f,g,h,i){var _=this
_.a=a
_.b=b
_.c=c
_.d=d
_.e=e
_.f=f
_.r=g
_.w=h
_.x=i},
bO:function bO(a,b,c,d){var _=this
_.a=a
_.b=b
_.c=c
_.d=d},
dH:function dH(){},
dI:function dI(){},
cN:function cN(a,b,c,d,e,f,g,h){var _=this
_.a=a
_.b=b
_.c=c
_.d=d
_.e=e
_.f=f
_.r=g
_.w=h},
ap:function ap(a,b){this.a=a
this.b=b},
dJ:function dJ(){},
aZ:function aZ(a,b,c){this.a=a
this.d=b
this.f=c},
bS:function bS(a,b,c,d){var _=this
_.a=a
_.c=b
_.d=c
_.e=d},
cO:function cO(a,b,c){var _=this
_.a=a
_.b=$
_.c=null
_.d=$
_.e=b
_.f=c
_.r=null
_.w=0
_.x=!1},
bf:function bf(a,b,c,d,e,f){var _=this
_.a=a
_.b=b
_.c=c
_.d=d
_.e=e
_.f=f},
b8:function b8(a,b,c,d){var _=this
_.a=a
_.b=b
_.c=c
_.d=d
_.f=_.e=0
_.w=_.r=$},
cu:function cu(a,b,c,d){var _=this
_.a=a
_.b=b
_.c=c
_.d=d
_.e=$
_.f=null
_.r=!1},
eX:function eX(a,b,c,d,e,f,g,h,i,j,k,l,m){var _=this
_.a=a
_.b=b
_.c=c
_.d=d
_.e=e
_.f=f
_.r=g
_.w=h
_.x=i
_.y=j
_.z=k
_.Q=l
_.as=m},
eJ:function eJ(a,b,c,d,e,f){var _=this
_.a=a
_.b=b
_.c=c
_.d=d
_.e=e
_.f=f},
aS:function aS(a,b,c){this.a=a
this.b=b
this.c=c},
eI:function eI(a,b,c,d){var _=this
_.a=a
_.b=b
_.c=c
_.d=d},
db:function db(a,b,c,d,e,f,g,h,i,j,k,l,m){var _=this
_.a=a
_.b=b
_.c=c
_.d=d
_.e=e
_.f=f
_.r=g
_.w=h
_.x=i
_.y=j
_.z=k
_.Q=l
_.as=m
_.cy=_.cx=_.CW=_.ch=_.ay=_.ax=_.at=null
_.ok=_.k4=_.k3=_.k2=_.k1=_.id=_.go=_.fy=_.fx=_.fr=_.dy=_.dx=_.db=0},
eN:function eN(a){this.a=a},
eO:function eO(){},
eQ:function eQ(a,b,c,d,e,f){var _=this
_.a=a
_.b=b
_.c=c
_.d=d
_.e=e
_.f=f},
eP:function eP(a){this.a=a},
eR:function eR(){},
eL:function eL(a){this.a=a},
eM:function eM(a){this.a=a},
K(a,b){var t,s
if(0>=a.length)return A.a(a,0)
t=a[0]
if(0>=b.length)return A.a(b,0)
t=t.q(0,b[0])
if(1>=a.length)return A.a(a,1)
s=a[1]
if(1>=b.length)return A.a(b,1)
return A.b([t,s.q(0,b[1])],u.W)},
f_(a,b){var t,s
if(0>=a.length)return A.a(a,0)
t=a[0]
if(1>=b.length)return A.a(b,1)
t=t.k(0,b[1])
if(1>=a.length)return A.a(a,1)
s=a[1]
if(0>=b.length)return A.a(b,0)
return t.q(0,s.k(0,b[0]))},
f0(a,b){var t,s
if(0>=a.length)return A.a(a,0)
t=a[0]
if(0>=b.length)return A.a(b,0)
t=t.k(0,b[0])
if(1>=a.length)return A.a(a,1)
s=a[1]
if(1>=b.length)return A.a(b,1)
return t.j(0,s.k(0,b[1]))},
j1(a){var t,s,r,q,p,o,n,m,l,k,j,i,h="kind",g=u.N,f=A.C(g,u.H)
for(t=u.a,s=t.a(a.i(0,"points")).ga9(),s=s.gv(s),r=u.j,q=u.n;s.l();){p=s.gt()
o=p.a
n=A.b([],q)
for(p=r.a(p.b),m=p.length,l=0;l<p.length;p.length===m||(0,A.l)(p),++l)n.push(A.U(p[l]))
f.p(0,"p"+o,n)}g=A.C(g,u.gj)
for(s=r.a(a.i(0,"curves")),q=s.length,l=0;l<s.length;s.length===q||(0,A.l)(s),++l){k=s[l]
p=A.N(J.c(k,"id"))
t.a(k)
o=A.N(k.i(0,"id"))
n=A.N(k.i(0,h))
m=A.n(J.O(k.i(0,h),"circle")?k.i(0,"center"):k.i(0,"from"))
j=J.O(k.i(0,h),"circle")?null:"p"+A.n(k.i(0,"to"))
if(J.O(k.i(0,h),"line"))i=null
else{i=k.i(0,"bulge")
i=A.U(i==null?k.i(0,"radius"):i)}g.p(0,p,new A.at(o,n,"p"+m,j,i))}s=A.b([],u.c7)
for(r=r.a(a.i(0,"rules")),q=r.length,l=0;l<r.length;r.length===q||(0,A.l)(r),++l)s.push(t.a(r[l]))
return new A.eb(f,g,s)},
k_(a,b,c){var t,s=a==null?null:a+" "+J.iz(c," "),r=s==null,q=r?null:$.dh.i(0,s)
if(q!=null)return q
t=A.hj(A.hc(b.bz(c)),null)
if(!r){if($.dh.a>3)$.dh.bs(0)
$.dh.p(0,s,t)}return t},
kz(a2){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1=null
try{t=u.a.a(B.i.bt(a2,a1))
s=A.j1(t)
b=u._.a(J.c(t,"targets"))
if(b==null)b=B.a9
a=u.N
r=b.aj(0,new A.fm(),a,u.H)
q=s.gcF()
p=A.fO(J.c(t,"key"))
b=A.hN(J.c(t,"limit"))
o=A.fB(0,b==null?4000:b)
n=new A.fp(p,s,q,r,o)
b=r
m=n.$1(new A.a0(b,A.k(b).h("a0<1>")))
if(m.a!==B.m&&r.a!==0){m=n.$2$wish(B.w,!0)
if(m.a!==B.m)m=n.$1(B.w)}if(m.a!==B.m){l=A.b([],u.df)
m.d.G(0,new A.fn(l))
J.h6(l,new A.fo())
h=m.a
k=A.b([],u.s)
for(g=l,g=A.cb(g,0,A.di(4,"count",u.S),A.D(g).c),e=g.$ti,g=new A.aj(g,g.gu(0),e.h("aj<I.E>")),e=e.h("I.E");g.l();){b=g.d
j=b==null?e.a(b):b
J.af(k,j.a)}k=B.i.U(A.aO(["status","unsolved","cause",h.b,"rules",k],a,u.K),a1)
return k}i=m.c
h=A.C(a,u.z)
J.a7(h,"status","solved")
g=A.C(a,u.fG)
for(k=s.a,k=new A.ar(k,k.r,k.e,A.k(k).h("ar<1>"));k.l();){f=k.d
J.a7(g,J.iB(f,1),J.c(i,f))}J.a7(h,"points",g)
e=A.C(a,u.i)
for(k=s.b,k=new A.Q(k,k.r,k.e,A.k(k).h("Q<2>"));k.l();){d=k.d
if(d.e!=null){g=d.a
b=J.c(i,"c"+d.a)
if(0>=b.length)return A.a(b,0)
J.a7(e,g,b[0])}}J.a7(h,"curves",e)
if(J.O(J.c(t,"freedom"),!0))J.it(h,A.jA(s,s.cE().b,i))
k=B.i.U(h,a1)
return k}catch(a0){c=A.cx(a0)
$.dh.bs(0)
k=B.i.U(A.aO(["status","unsolved","cause",A.n(c),"rules",[]],u.N,u.K),a1)
return k}},
jA(c7,c8,c9){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1,a2,a3,a4,a5,a6,a7,a8,a9,b0,b1,b2,b3,b4,b5,b6,b7,b8,b9,c0,c1,c2=u.N,c3=u.S,c4=A.C(c2,c3),c5=u.n,c6=A.b([],c5)
for(t=c7.a,s=A.k(t).h("ar<1>"),r=new A.ar(t,t.r,t.e,s),q=0;r.l();){c4.p(0,r.d,q)
q+=2
B.a.B(c6,A.b([1,1],c5))}p=c7.gaW()
for(c5=c7.b,r=A.k(c5).h("Q<2>"),o=new A.Q(c5,c5.r,c5.e,r),n=1/p;o.l();){m=o.d
if(m.e==null)continue
l=q+1
c4.p(0,"c"+m.a,q)
B.a.n(c6,m.b==="arc"?n:1)
q=l}k=A.b([],u.gn)
j=A.bs(c2)
for(o=c8.length,n=u.i,m=u.w,i=0;i<o;++i){h=c8[i]
g=A.b([],m)
for(f=h.b,e=f.length,d=0;d<e;++d){c=c9.i(0,f[d])
c.toString
g.push(new Float64Array(A.R(c)))}c=h.c
b=new Float64Array(c)
a=A.b([],m)
for(a0=g.length,d=0;d<g.length;g.length===a0||(0,A.l)(g),++d){a1=g[d]
a.push(new Float64Array(c*a1.length))}h.d.$3(g,b,a)
for(a2=!1,a3=0;a3<c;++a3){a4=new Float64Array(q)
for(a5=0;a5<g.length;++a5){if(!(a5<e))return A.a(f,a5)
a6=c4.i(0,f[a5])
if(!(a5<g.length))return A.a(g,a5)
a7=g[a5].length
if(a6==null)continue
for(a0=a.length,a8=a3*a7,a9=c6.length,b0=0;b0<a7;++b0){b1=a6+b0
if(!(b1<q))return A.a(a4,b1)
b2=a4[b1]
if(!(a5<a0))return A.a(a,a5)
b3=a[a5]
b4=a8+b0
if(!(b4<b3.length))return A.a(b3,b4)
b4=b3[b4]
if(!(b1<a9))return A.a(c6,b1)
b3=c6[b1]
if(!(b1<q))return A.a(a4,b1)
a4[b1]=b2+b4*b3}}b5=B.d.ab(a4,0,new A.f4(),n)
for(a0=k.length,d=0;d<a0;++d){a8=k[d]
b6=a8.a
b7=a8.b
if(!(b6>=0&&b6<q))return A.a(a4,b6)
b8=a4[b6]
if(b8!==0)for(a8=b7.length,b9=0;b9<q;++b9){if(!(b9<q))return A.a(a4,b9)
a9=a4[b9]
if(!(b9<a8))return A.a(b7,b9)
b1=b7[b9]
if(!(b9<q))return A.a(a4,b9)
a4[b9]=a9-b8*b1}}for(b6=0,b9=1;b9<q;++b9){if(!(b9<q))return A.a(a4,b9)
a8=a4[b9]
if(!(b6>=0&&b6<q))return A.a(a4,b6)
if(Math.abs(a8)>Math.abs(a4[b6]))b6=b9}if(b5!==0){if(!(b6>=0&&b6<q))return A.a(a4,b6)
a8=Math.abs(a4[b6])<=1e-7*b5}else a8=!0
if(a8)continue
if(!(b6>=0&&b6<q))return A.a(a4,b6)
b8=a4[b6]
for(b9=0;b9<q;++b9){if(!(b9<q))return A.a(a4,b9)
a8=a4[b9]
if(!(b9<q))return A.a(a4,b9)
a4[b9]=a8/b8}for(d=0;d<a0;++d){b7=k[d].b
a8=b7.length
if(!(b6<a8))return A.a(b7,b6)
c0=b7[b6]
if(c0!==0)for(a9=b7.$flags|0,b9=0;b9<q;++b9){if(!(b9<a8))return A.a(b7,b9)
b1=b7[b9]
if(!(b9<q))return A.a(a4,b9)
b2=a4[b9]
a9&2&&A.q(b7)
b7[b9]=b1-c0*b2}}B.a.n(k,new A.bd(b6,a4))
a2=!0}if(!a2)j.n(0,B.j.a5(h.a,1))}o=A.bs(c3)
for(n=k.length,i=0;i<k.length;k.length===n||(0,A.l)(k),++i){m={}
g=k[i]
m.a=m.b=null
m.b=g.a
m.a=g.b
if(A.hk(q,c3).aa(0,new A.f5(m)))o.n(0,m.b)}c1=new A.f6(o,c4)
c3=u.s
o=A.b([],c3)
for(t=new A.ar(t,t.r,t.e,s);t.l();){s=t.d
if(c1.$2(s,2))o.push(s)}t=k.length
s=A.M(j,j.$ti.c)
n=A.b([],c3)
for(m=o.length,i=0;i<o.length;o.length===m||(0,A.l)(o),++i)n.push(B.j.a5(o[i],1))
c3=A.b([],c3)
for(c5=new A.Q(c5,c5.r,c5.e,r);c5.l();){r=c5.d
m=!1
if(B.a.X(o,r.c)){g=r.d
if(g==null||B.a.X(o,g))m=r.e==null||c1.$2("c"+r.a,1)}if(m)c3.push(r.a)}return A.aO(["degrees",q-t,"spare",s,"settledPoints",n,"settledCurves",c3],c2,u.z)},
at:function at(a,b,c,d,e){var _=this
_.a=a
_.b=b
_.c=c
_.d=d
_.e=e},
eb:function eb(a,b,c){this.a=a
this.b=b
this.c=c},
eu:function eu(a,b){this.a=a
this.b=b},
ey:function ey(a){this.a=a},
ev:function ev(a,b){this.a=a
this.b=b},
ew:function ew(a,b){this.a=a
this.b=b},
ez:function ez(){},
ex:function ex(){},
ec:function ec(a){this.a=a},
ed:function ed(a){this.a=a},
ee:function ee(a){this.a=a},
em:function em(a,b,c,d){var _=this
_.a=a
_.b=b
_.c=c
_.d=d},
en:function en(a,b,c,d){var _=this
_.a=a
_.b=b
_.c=c
_.d=d},
eo:function eo(a){this.a=a},
ep:function ep(a,b,c,d){var _=this
_.a=a
_.b=b
_.c=c
_.d=d},
eq:function eq(a,b,c,d,e){var _=this
_.a=a
_.b=b
_.c=c
_.d=d
_.e=e},
er:function er(a,b,c,d,e){var _=this
_.a=a
_.b=b
_.c=c
_.d=d
_.e=e},
es:function es(a,b,c){this.a=a
this.b=b
this.c=c},
et:function et(a){this.a=a},
ef:function ef(a){this.a=a},
eg:function eg(a){this.a=a},
eh:function eh(){},
ei:function ei(a,b){this.a=a
this.b=b},
ej:function ej(a,b){this.a=a
this.b=b},
ek:function ek(a,b,c,d){var _=this
_.a=a
_.b=b
_.c=c
_.d=d},
eA:function eA(a){this.a=a},
el:function el(a){this.a=a},
eB:function eB(){},
fm:function fm(){},
fp:function fp(a,b,c,d,e){var _=this
_.a=a
_.b=b
_.c=c
_.d=d
_.e=e},
fn:function fn(a){this.a=a},
fl:function fl(){},
fo:function fo(){},
f4:function f4(){},
f5:function f5(a){this.a=a},
f6:function f6(a,b){this.a=a
this.b=b},
f7:function f7(a,b,c){this.a=a
this.b=b
this.c=c},
ky(g0){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1,a2,a3,a4,a5,a6,a7,a8,a9,b0,b1,b2,b3,b4,b5,b6,b7,b8,b9,c0,c1,c2,c3,c4,c5,c6,c7,c8,c9,d0,d1,d2,d3,d4,d5,d6,d7,d8,d9,e0,e1,e2,e3,e4,e5,e6,e7,e8,e9,f0,f1,f2,f3=null,f4="kind",f5="length",f6="angle",f7="edge",f8="other",f9="point"
try{t=u.a.a(B.i.bt(g0,f3))
e0=u.j
s=e0.a(J.c(t,"points"))
r=e0.a(J.c(t,"constraints"))
q=u._.a(J.c(t,"target"))
if(J.y(s)<3||J.h5(r))throw A.d(B.t)
if(J.y(s)>32||J.y(r)>48){j=B.i.U(A.aO(["status","too-large","points",J.y(s),"constraints",J.y(r)],u.N,u.K),f3)
return j}p=0
for(;;){e1=p
e2=J.y(r)
if(typeof e1!=="number")return e1.A()
if(!(e1<e2))break
o=J.c(r,p)
if(J.O(J.c(o,f4),f5)&&A.U(J.c(o,f5))<0.01){j=B.i.U(A.aO(["status","below-minimum","relation",p],u.N,u.K),f3)
return j}if(J.O(J.c(o,f4),f6)){n=A.U(J.c(o,f6))
e1=n
if(typeof e1!=="number")return e1.A()
if(!(e1<0.01)){e1=n
if(typeof e1!=="number")return e1.V()
e1=e1>179.99}else e1=!0
if(e1){j=B.i.U(A.aO(["status","below-minimum","relation",p],u.N,u.K),f3)
return j}}e1=p
if(typeof e1!=="number")return e1.j()
p=e1+1}e1=u.N
e2=u.Y
e3=u.y
e4=!0
if(isFinite(1e-7))e4=!isFinite(1e-9)
if(e4)A.m(A.u("Geometry tolerances must be finite and positive.",f3))
m=new A.dx(A.C(e1,e2),A.C(e1,e3))
l=m.cK("origin",B.af,!0)
k=new A.bP(l,B.ag.aQ())
j=A.b([],u.fD)
i=0
e4=u.n
e5=isFinite(0)
for(;;){e6=i
e7=J.y(s)
if(typeof e6!=="number")return e6.A()
if(!(e6<e7))break
e6="p"+A.n(i)
e7=A.U(J.c(J.c(s,i),0))
e8=A.U(J.c(J.c(s,i),1))
e9=J.O(i,0)
if(!(isFinite(e7)&&isFinite(e8)&&e5))A.m(A.u("A point must be finite.",f3))
e7=A.aK(e9,e6,f3,f3,f3,f3,A.b([e7,e8,0],e4))
e8=m.c
e9=e7.a
if(e8.N(e9))A.m(A.u("Duplicate geometric parameter "+e9+".",f3))
e8.p(0,e9,e7)
J.af(j,new A.bQ(e6))
e6=i
if(typeof e6!=="number")return e6.j()
i=e6+1}h=j
g=1
for(;;){j=g
e5=J.y(h)
if(typeof j!=="number")return j.A()
if(!(j<e5))break
m.aR("xy"+A.n(g),J.c(h,g),k)
j=g
if(typeof j!=="number")return j.j()
g=j+1}f=new A.fw(h)
e=0
j=u.t
e5=u.s
for(;;){e6=e
e7=J.y(r)
if(typeof e6!=="number")return e6.A()
if(!(e6<e7))break
d=J.c(r,e)
c="constraint"+A.n(e)
b=A.N(J.c(d,f4))
switch(b){case"horizontal":a=f.$1(A.t(J.c(d,f7)))
m.aR(c,a.b,new A.bP(a.a,B.ah.aQ()))
break
case"vertical":a0=f.$1(A.t(J.c(d,f7)))
m.aR(c,a0.b,new A.bP(a0.a,B.ai.aQ()))
break
case"length":a1=f.$1(A.t(J.c(d,f7)))
a2=A.U(J.c(d,f5))
m.cp(c,a1.a,a1.b,m.co("length"+A.n(e),a2,0.01))
break
case"parallel":m.cH(c,f.$1(A.t(J.c(d,f7))),f.$1(A.t(J.c(d,f8))))
break
case"perpendicular":m.cI(c,f.$1(A.t(J.c(d,f7))),f.$1(A.t(J.c(d,f8))))
break
case"equal":m.cs(c,f.$1(A.t(J.c(d,f7))),f.$1(A.t(J.c(d,f8))))
break
case"angle":a3=A.U(J.c(d,f6))
e6=a3
if(typeof e6!=="number")return e6.k()
a4=e6*3.141592653589793/180
m.cl(c,f.$1(A.t(J.c(d,f7))),f.$1(A.t(J.c(d,f8))),m.bu("angle"+A.n(e),a4,0.000001,3.141591653589793))
break
case"midpoint":a5=J.c(h,A.t(J.c(d,f9)))
a6=f.$1(A.t(J.c(d,f7)))
a7=A.b([a5.a,a6.a.a,a6.b.a],e5)
e6=a7
e6=A.b1(e6,A.D(e6).c)
f0=A.M(e6,A.k(e6).c)
a8=f0
a9=A.b([],j)
for(e6=a7,e7=e6.length,f1=0;f1<e6.length;e6.length===e7||(0,A.l)(e6),++f1){b0=e6[f1]
J.af(a9,J.fz(a8,b0))}b1=a9
m.ae(A.d5(new A.fr(b1),c,a8,2,1,f3,1e-7,f3))
break
case"symmetric":b2=J.c(h,A.t(J.c(d,f9)))
b3=J.c(h,A.t(J.c(d,"otherPoint")))
b4=f.$1(A.t(J.c(d,"axis")))
b5=A.b([b2.a,b3.a,b4.a.a,b4.b.a],e5)
e6=b5
e6=A.b1(e6,A.D(e6).c)
f0=A.M(e6,A.k(e6).c)
b6=f0
b7=A.b([],j)
for(e6=b5,e7=e6.length,f1=0;f1<e6.length;e6.length===e7||(0,A.l)(e6),++f1){b8=e6[f1]
J.af(b7,J.fz(b6,b8))}b9=b7
m.ae(A.d5(new A.fs(b9),c,b6,2,1,f3,1e-7,f3))
break
case"concentric":c0=f.$1(A.t(J.c(d,f7)))
c1=f.$1(A.t(J.c(d,f8)))
c2=A.U(J.c(d,"bulge"))
c3=A.U(J.c(d,"otherBulge"))
if(J.h2(c2)<1e-10||J.h2(c3)<1e-10)throw A.d(B.t)
e6=c2
if(typeof e6!=="number")return A.z(e6)
e7=c2
if(typeof e7!=="number")return A.z(e7)
c4=(1/e6-e7)*0.25
e7=c3
if(typeof e7!=="number")return A.z(e7)
e6=c3
if(typeof e6!=="number")return A.z(e6)
c5=(1/e7-e6)*0.25
c6=A.b([c0.a.a,c0.b.a,c1.a.a,c1.b.a],e5)
e6=c6
e6=A.b1(e6,A.D(e6).c)
f0=A.M(e6,A.k(e6).c)
c7=f0
c8=A.b([],j)
for(e6=c6,e7=e6.length,f1=0;f1<e6.length;e6.length===e7||(0,A.l)(e6),++f1){c9=e6[f1]
J.af(c8,J.fz(c7,c9))}d0=c8
m.ae(A.d5(new A.ft(d0,c4,c5),c,c7,2,1,f3,1e-7,f3))
break
default:throw A.d(B.t)}e6=e
if(typeof e6!=="number")return e6.j()
e=e6+1}d1=A.b([],u.u)
if(q!=null){d2=A.t(q.i(0,"index"))
d3=e0.a(q.i(0,f9))
a9=d2
if(typeof a9!=="number")return a9.A()
if(!(a9<1)){a9=d2
b7=J.y(h)
if(typeof a9!=="number")return a9.cU()
a9=a9>=b7||J.y(d3)!==2}else a9=!0
if(a9)throw A.d(B.t)
J.af(d1,A.fC(f3,J.c(h,d2).a,A.b([A.U(J.c(d3,0)),A.U(J.c(d3,1)),0],e4),1))}a9=m
b7=a9.c
a9=a9.d
d4=A.hj(A.hc(new A.cM(A.x(new A.ai(b7,A.k(b7).h("ai<2>")),e2),A.x(new A.ai(a9,A.k(a9).h("ai<2>")),e3))),f3).bI(d1)
if(d4.a!==B.m){d5=A.b([],u.dx)
d4.d.G(0,new A.fu(d5))
J.h6(d5,new A.fv())
a9=d4.a
d6=A.b([],j)
for(j=d5,j=A.cb(j,0,A.di(4,"count",u.S),A.D(j).c),b7=j.$ti,j=new A.aj(j,j.gu(0),b7.h("aj<I.E>")),b7=b7.h("I.E");j.l();){c8=j.d
d7=c8==null?b7.a(c8):c8
J.af(d6,d7.a)}j=B.i.U(A.aO(["status","unsolved","cause",a9.b,"relations",d6],e1,u.K),f3)
return j}j=d4.gcC()
d8=A.b([],u.gy)
for(a9=h,b7=a9.length,f1=0;f1<a9.length;a9.length===b7||(0,A.l)(a9),++f1){d9=a9[f1]
c8=d4.c.i(0,d9.a)
c8.toString
J.af(d8,J.iC(c8,2).cO(0))}j=B.i.U(A.aO(["status","solved","degrees",j,"points",d8],e1,u.X),f3)
return j}catch(f2){j=u.N
j=B.i.U(A.aO(["status","unsolved"],j,j),f3)
return j}},
kt(){var t=v.G
t.solveBrickwrightOutline=A.hV(new A.fg())
t.solveBrickwrightDrawing=A.hV(new A.fh())},
fw:function fw(a){this.a=a},
fr:function fr(a){this.a=a},
fs:function fs(a){this.a=a},
ft:function ft(a,b,c){this.a=a
this.b=b
this.c=c},
fu:function fu(a){this.a=a},
fq:function fq(){},
fv:function fv(){},
fg:function fg(){},
fh:function fh(){},
ic(a){return v.mangledGlobalNames[a]},
kC(a){throw A.G(A.ho(a),new Error())},
X(){throw A.G(A.iS(""),new Error())},
cw(){throw A.G(A.iR(""),new Error())},
kD(){throw A.G(A.ho(""),new Error())},
hV(a){var t
if(typeof a=="function")throw A.d(A.u("Attempting to rewrap a JS function.",null))
t=function(b,c){return function(d){return b(c,d,arguments.length)}}(A.jt,a)
t[$.h_()]=a
return t},
jt(a,b,c){u.Z.a(a)
if(A.t(c)>=1)return a.$1(b)
return a.$0()},
i8(a,b,c){A.k8(c,u.o,"T","max")
return Math.max(c.a(a),c.a(b))}},B={}
var w=[A,J,B]
var $={}
A.fF.prototype={}
J.cQ.prototype={
S(a,b){return a===b},
gE(a){return A.cW(a)},
m(a){return"Instance of '"+A.cX(a)+"'"},
gR(a){return A.aI(A.fR(this))}}
J.bV.prototype={
m(a){return String(a)},
am(a,b){A.hM(b)
return b&&a},
gE(a){return a?519018:218159},
gR(a){return A.aI(u.v)},
$ia3:1,
$ir:1}
J.bW.prototype={
S(a,b){return null==b},
m(a){return"null"},
gE(a){return 0},
$ia3:1}
J.bY.prototype={$ia9:1}
J.aN.prototype={
gE(a){return 0},
m(a){return String(a)}}
J.cV.prototype={}
J.aF.prototype={}
J.aA.prototype={
m(a){var t=a[$.ie()]
if(t==null)t=a[$.h_()]
if(t==null)return this.bL(a)
return"JavaScript function for "+J.aV(t)},
$iax:1}
J.bo.prototype={
gE(a){return 0},
m(a){return String(a)}}
J.bq.prototype={
gE(a){return 0},
m(a){return String(a)}}
J.p.prototype={
n(a,b){A.D(a).c.a(b)
a.$flags&1&&A.q(a,29)
a.push(b)},
B(a,b){A.D(a).h("h<1>").a(b)
a.$flags&1&&A.q(a,"addAll",2)
this.bV(a,b)
return},
bV(a,b){var t,s
u.b.a(b)
t=b.length
if(t===0)return
if(a===b)throw A.d(A.a_(a))
for(s=0;s<t;++s)a.push(b[s])},
ac(a,b,c){var t=A.D(a)
return new A.a2(a,t.D(c).h("1(2)").a(b),t.h("@<1>").D(c).h("a2<1,2>"))},
aP(a,b){var t,s=A.a1(a.length,"",!1,u.N)
for(t=0;t<a.length;++t)this.p(s,t,A.n(a[t]))
return s.join(b)},
I(a,b){return A.cb(a,0,A.di(b,"count",u.S),A.D(a).c)},
ab(a,b,c,d){var t,s,r
d.a(b)
A.D(a).D(d).h("1(1,2)").a(c)
t=a.length
for(s=b,r=0;r<t;++r){s=c.$2(s,a[r])
if(a.length!==t)throw A.d(A.a_(a))}return s},
K(a,b){if(!(b>=0&&b<a.length))return A.a(a,b)
return a[b]},
gaL(a){if(a.length>0)return a[0]
throw A.d(A.bU())},
gai(a){var t=a.length
if(t>0)return a[t-1]
throw A.d(A.bU())},
W(a,b){var t,s
A.D(a).h("r(1)").a(b)
t=a.length
for(s=0;s<t;++s){if(b.$1(a[s]))return!0
if(a.length!==t)throw A.d(A.a_(a))}return!1},
aZ(a,b){var t,s,r,q,p,o=A.D(a)
o.h("e(1,1)?").a(b)
a.$flags&2&&A.q(a,"sort")
t=a.length
if(t<2)return
if(b==null)b=J.jI()
if(t===2){s=a[0]
r=a[1]
o=b.$2(s,r)
if(typeof o!=="number")return o.V()
if(o>0){a[0]=r
a[1]=s}return}q=0
if(o.c.b(null))for(p=0;p<a.length;++p)if(a[p]===void 0){a[p]=null;++q}a.sort(A.k9(b,2))
if(q>0)this.cc(a,q)},
aY(a){return this.aZ(a,null)},
cc(a,b){var t,s=a.length
for(;t=s-1,s>0;s=t)if(a[t]===null){a[t]=void 0;--b
if(b===0)break}},
ag(a,b){var t,s=a.length
if(0>=s)return-1
for(t=0;t<s;++t){if(!(t<a.length))return A.a(a,t)
if(J.O(a[t],b))return t}return-1},
X(a,b){var t
for(t=0;t<a.length;++t)if(J.O(a[t],b))return!0
return!1},
gH(a){return a.length===0},
gby(a){return a.length!==0},
m(a){return A.fE(a,"[","]")},
gv(a){return new J.aW(a,a.length,A.D(a).h("aW<1>"))},
gE(a){return A.cW(a)},
gu(a){return a.length},
i(a,b){A.t(b)
if(!(b>=0&&b<a.length))throw A.d(A.dj(a,b))
return a[b]},
p(a,b,c){A.D(a).c.a(c)
a.$flags&2&&A.q(a)
if(!(b>=0&&b<a.length))throw A.d(A.dj(a,b))
a[b]=c},
cv(a,b){var t
A.D(a).h("r(1)").a(b)
if(0>=a.length)return-1
for(t=0;t<a.length;++t)if(b.$1(a[t]))return t
return-1},
$iaq:1,
$iv:1,
$ih:1,
$if:1}
J.cR.prototype={
cQ(a){var t,s,r
if(!Array.isArray(a))return null
t=a.$flags|0
if((t&4)!==0)s="const, "
else if((t&2)!==0)s="unmodifiable, "
else s=(t&1)!==0?"fixed, ":""
r="Instance of '"+A.cX(a)+"'"
if(s==="")return r
return r+" ("+s+"length: "+a.length+")"}}
J.dP.prototype={}
J.aW.prototype={
gt(){var t=this.d
return t==null?this.$ti.c.a(t):t},
l(){var t,s=this,r=s.a,q=r.length
if(s.b!==q){r=A.l(r)
throw A.d(r)}t=s.c
if(t>=q){s.d=null
return!1}s.d=r[t]
s.c=t+1
return!0},
$iH:1}
J.b0.prototype={
T(a,b){var t
A.U(b)
if(a<b)return-1
else if(a>b)return 1
else if(a===b){if(a===0){t=this.gaO(b)
if(this.gaO(a)===t)return 0
if(this.gaO(a))return-1
return 1}return 0}else if(isNaN(a)){if(isNaN(b))return 0
return 1}else return-1},
gaO(a){return a===0?1/a<0:a<0},
bq(a){return Math.abs(a)},
cu(a){var t,s
if(a>=0){if(a<=2147483647)return a|0}else if(a>=-2147483648){t=a|0
return a===t?t:t-1}s=Math.floor(a)
if(isFinite(s))return s
throw A.d(A.d4(""+a+".floor()"))},
aK(a,b,c){if(this.T(b,c)>0)throw A.d(A.i3(b))
if(this.T(a,b)<0)return b
if(this.T(a,c)>0)return c
return a},
m(a){if(a===0&&1/a<0)return"-0.0"
else return""+a},
gE(a){var t,s,r,q,p=a|0
if(a===p)return p&536870911
t=Math.abs(a)
s=Math.log(t)/0.6931471805599453|0
r=Math.pow(2,s)
q=t<1?t/r:r/t
return((q*9007199254740992|0)+(q*3542243181176521|0))*599197+s*1259&536870911},
bH(a,b){var t=a%b
if(t===0)return 0
if(t>0)return t
return t+b},
b1(a,b){if((a|0)===a)if(b>=1||b<-1)return a/b|0
return this.bl(a,b)},
a3(a,b){return(a|0)===a?a/b|0:this.bl(a,b)},
bl(a,b){var t=a/b
if(t>=-2147483648&&t<=2147483647)return t|0
if(t>0){if(t!==1/0)return Math.floor(t)}else if(t>-1/0)return Math.ceil(t)
throw A.d(A.d4("Result of truncating division is "+A.n(t)+": "+A.n(a)+" ~/ "+b))},
bi(a,b){var t
if(a>0)t=this.ce(a,b)
else{t=b>31?31:b
t=a>>t>>>0}return t},
ce(a,b){return b>31?0:a>>>b},
gR(a){return A.aI(u.o)},
$iag:1,
$ii:1,
$iY:1}
J.bn.prototype={
bq(a){return Math.abs(a)},
gR(a){return A.aI(u.S)},
$ia3:1,
$ie:1}
J.bX.prototype={
gR(a){return A.aI(u.i)},
$ia3:1}
J.aM.prototype={
bJ(a,b){var t=b.length
if(t>a.length)return!1
return b===a.substring(0,t)},
a6(a,b,c){return a.substring(b,A.fI(b,c,a.length))},
a5(a,b){return this.a6(a,b,null)},
k(a,b){var t,s
if(0>=b)return""
if(b===1||a.length===0)return a
if(b!==b>>>0)throw A.d(B.R)
for(t=a,s="";;){if((b&1)===1)s=t+s
b=b>>>1
if(b===0)break
t+=t}return s},
cG(a,b,c){var t=b-a.length
if(t<=0)return a
return this.k(c,t)+a},
T(a,b){var t
A.N(b)
if(a===b)t=0
else t=a<b?-1:1
return t},
m(a){return a},
gE(a){var t,s,r
for(t=a.length,s=0,r=0;r<t;++r){s=s+a.charCodeAt(r)&536870911
s=s+((s&524287)<<10)&536870911
s^=s>>6}s=s+((s&67108863)<<3)&536870911
s^=s>>11
return s+((s&16383)<<15)&536870911},
gR(a){return A.aI(u.N)},
gu(a){return a.length},
i(a,b){A.t(b)
if(b>=a.length)throw A.d(A.dj(a,b))
return a[b]},
$iaq:1,
$ia3:1,
$iag:1,
$ihs:1,
$ij:1}
A.br.prototype={
m(a){return"LateInitializationError: "+this.a}}
A.e3.prototype={}
A.v.prototype={}
A.I.prototype={
gv(a){var t=this
return new A.aj(t,t.gu(t),A.k(t).h("aj<I.E>"))},
gH(a){return this.gu(this)===0},
aa(a,b){var t,s,r=this
A.k(r).h("r(I.E)").a(b)
t=r.gu(r)
for(s=0;s<t;++s){if(!b.$1(r.K(0,s)))return!1
if(t!==r.gu(r))throw A.d(A.a_(r))}return!0},
ac(a,b,c){var t=A.k(this)
return new A.a2(this,t.D(c).h("1(I.E)").a(b),t.h("@<I.E>").D(c).h("a2<1,2>"))}}
A.ca.prototype={
gc2(){var t=J.y(this.a),s=this.c
if(s==null||s>t)return t
return s},
gcg(){var t=J.y(this.a),s=this.b
if(s>t)return t
return s},
gu(a){var t,s=J.y(this.a),r=this.b
if(r>=s)return 0
t=this.c
if(t==null||t>=s)return s-r
return t-r},
K(a,b){var t=this,s=t.gcg()+b
if(b<0||s>=t.gc2())throw A.d(A.dO(b,t.gu(0),t,null,"index"))
return J.h3(t.a,s)},
cP(a,b){var t,s,r,q=this,p=q.b,o=q.a,n=J.cv(o),m=n.gu(o),l=q.c
if(l!=null&&l<m)m=l
t=m-p
if(t<=0){o=q.$ti.c
return b?J.hm(0,o):J.hl(0,o)}s=A.a1(t,n.K(o,p),b,q.$ti.c)
for(r=1;r<t;++r){B.a.p(s,r,n.K(o,p+r))
if(n.gu(o)<m)throw A.d(A.a_(q))}return s},
cO(a){return this.cP(0,!0)}}
A.aj.prototype={
gt(){var t=this.d
return t==null?this.$ti.c.a(t):t},
l(){var t,s=this,r=s.a,q=J.cv(r),p=q.gu(r)
if(s.b!==p)throw A.d(A.a_(r))
t=s.c
if(t>=p){s.d=null
return!1}s.d=q.K(r,t);++s.c
return!0},
$iH:1}
A.b2.prototype={
gv(a){return new A.c0(J.av(this.a),this.b,A.k(this).h("c0<1,2>"))},
gu(a){return J.y(this.a)}}
A.bK.prototype={$iv:1}
A.c0.prototype={
l(){var t=this,s=t.b
if(s.l()){t.a=t.c.$1(s.gt())
return!0}t.a=null
return!1},
gt(){var t=this.a
return t==null?this.$ti.y[1].a(t):t},
$iH:1}
A.a2.prototype={
gu(a){return J.y(this.a)},
K(a,b){return this.b.$1(J.h3(this.a,b))}}
A.al.prototype={
gv(a){return new A.b6(J.av(this.a),this.b,this.$ti.h("b6<1>"))}}
A.b6.prototype={
l(){var t,s
for(t=this.a,s=this.b;t.l();)if(s.$1(t.gt()))return!0
return!1},
gt(){return this.a.gt()},
$iH:1}
A.bL.prototype={
gv(a){return B.K},
gu(a){return 0},
aa(a,b){this.$ti.h("r(1)").a(b)
return!0}}
A.bM.prototype={
l(){return!1},
gt(){throw A.d(A.bU())},
$iH:1}
A.ah.prototype={
su(a,b){throw A.d(A.d4("Cannot change the length of a fixed-length list"))},
n(a,b){A.W(a).h("ah.E").a(b)
throw A.d(A.d4("Cannot add to a fixed-length list"))}}
A.bd.prototype={$r:"+(1,2)",$s:1}
A.be.prototype={$r:"+(1,2,3)",$s:2}
A.bH.prototype={}
A.bG.prototype={
gH(a){return this.gu(this)===0},
m(a){return A.dX(this)},
ga9(){return new A.au(this.cr(),A.k(this).h("au<w<1,2>>"))},
cr(){var t=this
return function(){var s=0,r=1,q=[],p,o,n,m,l
return function $async$ga9(a,b,c){if(b===1){q.push(c)
s=r}for(;;)switch(s){case 0:p=t.gO(),p=p.gv(p),o=A.k(t),n=o.y[1],o=o.h("w<1,2>")
case 2:if(!p.l()){s=3
break}m=p.gt()
l=t.i(0,m)
s=4
return a.b=new A.w(m,l==null?n.a(l):l,o),1
case 4:s=2
break
case 3:return 0
case 1:return a.c=q.at(-1),3}}}},
aj(a,b,c,d){var t=A.C(c,d)
this.G(0,new A.dw(this,A.k(this).D(c).D(d).h("w<1,2>(3,4)").a(b),t))
return t},
$iS:1}
A.dw.prototype={
$2(a,b){var t=A.k(this.a),s=this.b.$2(t.c.a(a),t.y[1].a(b))
this.c.p(0,s.a,s.b)},
$S(){return A.k(this.a).h("~(1,2)")}}
A.aX.prototype={
gu(a){return this.b.length},
gb9(){var t=this.$keys
if(t==null){t=Object.keys(this.a)
this.$keys=t}return t},
N(a){if(typeof a!="string")return!1
if("__proto__"===a)return!1
return this.a.hasOwnProperty(a)},
i(a,b){if(!this.N(b))return null
return this.b[this.a[b]]},
G(a,b){var t,s,r,q
this.$ti.h("~(1,2)").a(b)
t=this.gb9()
s=this.b
for(r=t.length,q=0;q<r;++q)b.$2(t[q],s[q])},
gO(){return new A.cg(this.gb9(),this.$ti.h("cg<1>"))}}
A.cg.prototype={
gu(a){return this.a.length},
gv(a){var t=this.a
return new A.b9(t,t.length,this.$ti.h("b9<1>"))}}
A.b9.prototype={
gt(){var t=this.d
return t==null?this.$ti.c.a(t):t},
l(){var t=this,s=t.c
if(s>=t.b){t.d=null
return!1}t.d=t.a[s]
t.c=s+1
return!0},
$iH:1}
A.bI.prototype={
n(a,b){A.k(this).c.a(b)
A.hd()},
aS(a,b){A.hd()}}
A.bJ.prototype={
gu(a){return this.b},
gv(a){var t,s=this,r=s.$keys
if(r==null){r=Object.keys(s.a)
s.$keys=r}t=r
return new A.b9(t,t.length,s.$ti.h("b9<1>"))}}
A.cP.prototype={
S(a,b){if(b==null)return!1
return b instanceof A.bm&&this.a.S(0,b.a)&&A.fW(this)===A.fW(b)},
gE(a){return A.fH(this.a,A.fW(this),B.p,B.p)},
m(a){var t=B.a.aP([A.aI(this.$ti.c)],", ")
return this.a.m(0)+" with "+("<"+t+">")}}
A.bm.prototype={
$2(a,b){return this.a.$1$2(a,b,this.$ti.y[0])},
$S(){return A.kq(A.f8(this.a),this.$ti)}}
A.e_.prototype={
$0(){return B.n.cu(1000*this.a.now())},
$S:8}
A.c7.prototype={}
A.e8.prototype={
P(a){var t,s,r=this,q=new RegExp(r.a).exec(a)
if(q==null)return null
t=Object.create(null)
s=r.b
if(s!==-1)t.arguments=q[s+1]
s=r.c
if(s!==-1)t.argumentsExpr=q[s+1]
s=r.d
if(s!==-1)t.expr=q[s+1]
s=r.e
if(s!==-1)t.method=q[s+1]
s=r.f
if(s!==-1)t.receiver=q[s+1]
return t}}
A.c5.prototype={
m(a){return"Null check operator used on a null value"}}
A.cS.prototype={
m(a){var t,s=this,r="NoSuchMethodError: method not found: '",q=s.b
if(q==null)return"NoSuchMethodError: "+s.a
t=s.c
if(t==null)return r+q+"' ("+s.a+")"
return r+q+"' on '"+t+"' ("+s.a+")"}}
A.d3.prototype={
m(a){var t=this.a
return t.length===0?"Error":"Error: "+t}}
A.dZ.prototype={
m(a){return"Throw of null ('"+(this.a===null?"null":"undefined")+"' from JavaScript)"}}
A.Z.prototype={
m(a){var t=this.constructor,s=t==null?null:t.name
return"Closure '"+A.id(s==null?"unknown":s)+"'"},
$iax:1,
gcT(){return this},
$C:"$1",
$R:1,
$D:null}
A.cB.prototype={$C:"$0",$R:0}
A.cC.prototype={$C:"$2",$R:2}
A.d1.prototype={}
A.d0.prototype={
m(a){var t=this.$static_name
if(t==null)return"Closure of unknown static method"
return"Closure '"+A.id(t)+"'"}}
A.bk.prototype={
S(a,b){if(b==null)return!1
if(this===b)return!0
if(!(b instanceof A.bk))return!1
return this.$_target===b.$_target&&this.a===b.a},
gE(a){return(A.i9(this.a)^A.cW(this.$_target))>>>0},
m(a){return"Closure '"+this.$_name+"' of "+("Instance of '"+A.cX(this.a)+"'")}}
A.cY.prototype={
m(a){return"RuntimeError: "+this.a}}
A.aB.prototype={
gu(a){return this.a},
gH(a){return this.a===0},
gO(){return new A.a0(this,A.k(this).h("a0<1>"))},
ga9(){return new A.aa(this,A.k(this).h("aa<1,2>"))},
N(a){var t,s
if(typeof a=="string"){t=this.b
if(t==null)return!1
return t[a]!=null}else if(typeof a=="number"&&(a&0x3fffffff)===a){s=this.c
if(s==null)return!1
return s[a]!=null}else return this.cw(a)},
cw(a){var t=this.d
if(t==null)return!1
return this.aM(this.b8(t,a),a)>=0},
B(a,b){A.k(this).h("S<1,2>").a(b).G(0,new A.dQ(this))},
i(a,b){var t,s,r,q,p=null
if(typeof b=="string"){t=this.b
if(t==null)return p
s=t[b]
r=s==null?p:s.b
return r}else if(typeof b=="number"&&(b&0x3fffffff)===b){q=this.c
if(q==null)return p
s=q[b]
r=s==null?p:s.b
return r}else return this.cz(b)},
cz(a){var t,s,r=this.d
if(r==null)return null
t=this.b8(r,a)
s=this.aM(t,a)
if(s<0)return null
return t[s].b},
p(a,b,c){var t,s,r=this,q=A.k(r)
q.c.a(b)
q.y[1].a(c)
if(typeof b=="string"){t=r.b
r.b3(t==null?r.b=r.aE():t,b,c)}else if(typeof b=="number"&&(b&0x3fffffff)===b){s=r.c
r.b3(s==null?r.c=r.aE():s,b,c)}else r.cA(b,c)},
cA(a,b){var t,s,r,q,p=this,o=A.k(p)
o.c.a(a)
o.y[1].a(b)
t=p.d
if(t==null)t=p.d=p.aE()
s=p.bw(a)
r=t[s]
if(r==null)t[s]=[p.ao(a,b)]
else{q=p.aM(r,a)
if(q>=0)r[q].b=b
else r.push(p.ao(a,b))}},
ak(a,b){var t,s,r=this,q=A.k(r)
q.c.a(a)
q.h("2()").a(b)
if(r.N(a)){t=r.i(0,a)
return t==null?q.y[1].a(t):t}s=b.$0()
r.p(0,a,s)
return s},
bs(a){var t=this
if(t.a>0){t.b=t.c=t.d=t.e=t.f=null
t.a=0
t.b4()}},
G(a,b){var t,s,r=this
A.k(r).h("~(1,2)").a(b)
t=r.e
s=r.r
while(t!=null){b.$2(t.a,t.b)
if(s!==r.r)throw A.d(A.a_(r))
t=t.c}},
b3(a,b,c){var t,s=A.k(this)
s.c.a(b)
s.y[1].a(c)
t=a[b]
if(t==null)a[b]=this.ao(b,c)
else t.b=c},
b4(){this.r=this.r+1&1073741823},
ao(a,b){var t=this,s=A.k(t),r=new A.dU(s.c.a(a),s.y[1].a(b))
if(t.e==null)t.e=t.f=r
else t.f=t.f.c=r;++t.a
t.b4()
return r},
bw(a){return J.ad(a)&1073741823},
b8(a,b){return a[this.bw(b)]},
aM(a,b){var t,s
if(a==null)return-1
t=a.length
for(s=0;s<t;++s)if(J.O(a[s].a,b))return s
return-1},
m(a){return A.dX(this)},
aE(){var t=Object.create(null)
t["<non-identifier-key>"]=t
delete t["<non-identifier-key>"]
return t},
$ihp:1}
A.dQ.prototype={
$2(a,b){var t=this.a,s=A.k(t)
t.p(0,s.c.a(a),s.y[1].a(b))},
$S(){return A.k(this.a).h("~(1,2)")}}
A.dU.prototype={}
A.a0.prototype={
gu(a){return this.a.a},
gH(a){return this.a.a===0},
gv(a){var t=this.a
return new A.ar(t,t.r,t.e,this.$ti.h("ar<1>"))}}
A.ar.prototype={
gt(){return this.d},
l(){var t,s=this,r=s.a
if(s.b!==r.r)throw A.d(A.a_(r))
t=s.c
if(t==null){s.d=null
return!1}else{s.d=t.a
s.c=t.c
return!0}},
$iH:1}
A.ai.prototype={
gu(a){return this.a.a},
gv(a){var t=this.a
return new A.Q(t,t.r,t.e,this.$ti.h("Q<1>"))}}
A.Q.prototype={
gt(){return this.d},
l(){var t,s=this,r=s.a
if(s.b!==r.r)throw A.d(A.a_(r))
t=s.c
if(t==null){s.d=null
return!1}else{s.d=t.b
s.c=t.c
return!0}},
$iH:1}
A.aa.prototype={
gu(a){return this.a.a},
gv(a){var t=this.a
return new A.c_(t,t.r,t.e,this.$ti.h("c_<1,2>"))}}
A.c_.prototype={
gt(){var t=this.d
t.toString
return t},
l(){var t,s=this,r=s.a
if(s.b!==r.r)throw A.d(A.a_(r))
t=s.c
if(t==null){s.d=null
return!1}else{s.d=new A.w(t.a,t.b,s.$ti.h("w<1,2>"))
s.c=t.c
return!0}},
$iH:1}
A.fc.prototype={
$1(a){return this.a(a)},
$S:5}
A.fd.prototype={
$2(a,b){return this.a(a,b)},
$S:14}
A.fe.prototype={
$1(a){return this.a(A.N(a))},
$S:36}
A.aG.prototype={
m(a){return this.bm(!1)},
bm(a){var t,s,r,q,p,o=this.c3(),n=this.aC(),m=(a?"Record ":"")+"("
for(t=o.length,s="",r=0;r<t;++r,s=", "){m+=s
q=o[r]
if(typeof q=="string")m=m+q+": "
if(!(r<n.length))return A.a(n,r)
p=n[r]
m=a?m+A.hu(p):m+A.n(p)}m+=")"
return m.charCodeAt(0)==0?m:m},
c3(){var t,s=this.$s
while($.eK.length<=s)B.a.n($.eK,null)
t=$.eK[s]
if(t==null){t=this.c0()
B.a.p($.eK,s,t)}return t},
c0(){var t,s,r,q=this.$r,p=q.indexOf("("),o=q.substring(1,p),n=q.substring(p),m=n==="()"?0:n.replace(/[^,]/g,"").length+1,l=u.K,k=J.aL(m,l)
for(t=0;t<m;++t)k[t]=t
if(o!==""){s=o.split(",")
t=s.length
for(r=m;t>0;){--r;--t
B.a.p(k,r,s[t])}}return A.x(k,l)}}
A.bx.prototype={
aC(){return[this.a,this.b]},
S(a,b){if(b==null)return!1
return b instanceof A.bx&&this.$s===b.$s&&J.O(this.a,b.a)&&J.O(this.b,b.b)},
gE(a){return A.fH(this.$s,this.a,this.b,B.p)}}
A.by.prototype={
aC(){return[this.a,this.b,this.c]},
S(a,b){var t=this
if(b==null)return!1
return b instanceof A.by&&t.$s===b.$s&&J.O(t.a,b.a)&&J.O(t.b,b.b)&&J.O(t.c,b.c)},
gE(a){var t=this
return A.fH(t.$s,t.a,t.b,t.c)}}
A.bv.prototype={
gR(a){return B.ab},
$ia3:1}
A.c3.prototype={
c4(a,b,c,d){var t=A.aC(b,0,c,d,null)
throw A.d(t)},
b6(a,b,c,d){if(b>>>0!==b||b>c)this.c4(a,b,c,d)}}
A.as.prototype={
gu(a){return a.length},
bh(a,b,c,d,e){var t,s,r=a.length
this.b6(a,b,r,"start")
this.b6(a,c,r,"end")
if(b>c)throw A.d(A.aC(b,0,c,null,null))
t=c-b
s=d.length
if(s-e<t)throw A.d(A.aD("Not enough elements"))
if(e!==0||s!==t)d=d.subarray(e,e+t)
a.set(d,b)},
$iaq:1,
$ibp:1}
A.b3.prototype={
i(a,b){A.t(b)
A.fP(b,a,a.length)
return a[b]},
p(a,b,c){A.am(c)
a.$flags&2&&A.q(a)
A.fP(b,a,a.length)
a[b]=c},
an(a,b,c,d){u.l.a(d)
a.$flags&2&&A.q(a,5)
if(u.d4.b(d)){this.bh(a,b,c,d,0)
return}this.b0(a,b,c,d,0)},
$iv:1,
$ih:1,
$if:1}
A.b4.prototype={
an(a,b,c,d){u.hb.a(d)
a.$flags&2&&A.q(a,5)
if(u.eB.b(d)){this.bh(a,b,c,d,0)
return}this.b0(a,b,c,d,0)},
$iv:1,
$ih:1,
$if:1}
A.c1.prototype={
gR(a){return B.ac},
$ia3:1,
$iP:1}
A.c2.prototype={
gR(a){return B.ad},
i(a,b){A.t(b)
A.fP(b,a,a.length)
return a[b]},
$ia3:1,
$ifD:1}
A.ch.prototype={}
A.ci.prototype={}
A.cj.prototype={}
A.ck.prototype={}
A.ak.prototype={
h(a){return A.cs(v.typeUniverse,this,a)},
D(a){return A.hJ(v.typeUniverse,this,a)}}
A.d7.prototype={}
A.eU.prototype={
m(a){return A.a4(this.a,null)}}
A.d6.prototype={
m(a){return this.a}}
A.bA.prototype={}
A.bg.prototype={
gt(){var t=this.b
return t==null?this.$ti.c.a(t):t},
cd(a,b){var t,s,r
a=A.t(a)
b=b
t=this.a
for(;;)try{s=t(this,a,b)
return s}catch(r){b=r
a=1}},
l(){var t,s,r,q,p=this,o=null,n=0
for(;;){t=p.d
if(t!=null)try{if(t.l()){p.b=t.gt()
return!0}else p.d=null}catch(s){o=s
n=1
p.d=null}r=p.cd(n,o)
if(1===r)return!0
if(0===r){p.b=null
q=p.e
if(q==null||q.length===0){p.a=A.hD
return!1}if(0>=q.length)return A.a(q,-1)
p.a=q.pop()
n=0
o=null
continue}if(2===r){n=0
o=null
continue}if(3===r){o=p.c
p.c=null
q=p.e
if(q==null||q.length===0){p.b=null
p.a=A.hD
throw o
return!1}if(0>=q.length)return A.a(q,-1)
p.a=q.pop()
n=1
continue}throw A.d(A.aD("sync*"))}return!1},
aJ(a){var t,s,r=this
if(a instanceof A.au){t=a.a()
s=r.e
if(s==null)s=r.e=[]
B.a.n(s,r.a)
r.a=t
return 2}else{r.d=J.av(a)
return 2}},
$iH:1}
A.au.prototype={
gv(a){return new A.bg(this.a(),this.$ti.h("bg<1>"))}}
A.ba.prototype={
gv(a){var t=this,s=new A.bb(t,t.r,A.k(t).h("bb<1>"))
s.c=t.e
return s},
gu(a){return this.a},
X(a,b){var t
if((b&1073741823)===b){t=this.c
if(t==null)return!1
return u.g.a(t[b])!=null}else return this.c1(b)},
c1(a){var t=this.d
if(t==null)return!1
return this.aB(t[this.ar(a)],a)>=0},
n(a,b){var t,s,r=this
A.k(r).c.a(b)
if(typeof b=="string"&&b!=="__proto__"){t=r.b
return r.b5(t==null?r.b=A.fL():t,b)}else if(typeof b=="number"&&(b&1073741823)===b){s=r.c
return r.b5(s==null?r.c=A.fL():s,b)}else return r.bU(b)},
bU(a){var t,s,r,q=this
A.k(q).c.a(a)
t=q.d
if(t==null)t=q.d=A.fL()
s=q.ar(a)
r=t[s]
if(r==null)t[s]=[q.aF(a)]
else{if(q.aB(r,a)>=0)return!1
r.push(q.aF(a))}return!0},
aS(a,b){var t=this
if(typeof b=="string"&&b!=="__proto__")return t.bg(t.b,b)
else if(typeof b=="number"&&(b&1073741823)===b)return t.bg(t.c,b)
else return t.cb(b)},
cb(a){var t,s,r,q,p=this,o=p.d
if(o==null)return!1
t=p.ar(a)
s=o[t]
r=p.aB(s,a)
if(r<0)return!1
q=s.splice(r,1)[0]
if(0===s.length)delete o[t]
p.bo(q)
return!0},
b5(a,b){A.k(this).c.a(b)
if(u.g.a(a[b])!=null)return!1
a[b]=this.aF(b)
return!0},
bg(a,b){var t
if(a==null)return!1
t=u.g.a(a[b])
if(t==null)return!1
this.bo(t)
delete a[b]
return!0},
bb(){this.r=this.r+1&1073741823},
aF(a){var t,s=this,r=new A.da(A.k(s).c.a(a))
if(s.e==null)s.e=s.f=r
else{t=s.f
t.toString
r.c=t
s.f=t.b=r}++s.a
s.bb()
return r},
bo(a){var t=this,s=a.c,r=a.b
if(s==null)t.e=r
else s.b=r
if(r==null)t.f=s
else r.c=s;--t.a
t.bb()},
ar(a){return J.ad(a)&1073741823},
aB(a,b){var t,s
if(a==null)return-1
t=a.length
for(s=0;s<t;++s)if(J.O(a[s].a,b))return s
return-1}}
A.da.prototype={}
A.bb.prototype={
gt(){var t=this.d
return t==null?this.$ti.c.a(t):t},
l(){var t=this,s=t.c,r=t.a
if(t.b!==r.r)throw A.d(A.a_(r))
else if(s==null){t.d=null
return!1}else{t.d=t.$ti.h("1?").a(s.a)
t.c=s.b
return!0}},
$iH:1}
A.dV.prototype={
$2(a,b){this.a.p(0,this.b.a(a),this.c.a(b))},
$S:37}
A.F.prototype={
gv(a){return new A.aj(a,a.length,A.W(a).h("aj<F.E>"))},
K(a,b){if(!(b>=0&&b<a.length))return A.a(a,b)
return a[b]},
gH(a){return a.length===0},
gby(a){return a.length!==0},
gai(a){var t,s=a.length
if(s===0)throw A.d(A.bU())
t=s-1
if(!(t>=0))return A.a(a,t)
return a[t]},
aa(a,b){var t,s,r
A.W(a).h("r(F.E)").a(b)
t=a.length
for(s=t,r=0;r<t;++r){if(!(r<s))return A.a(a,r)
if(!b.$1(a[r]))return!1
s=a.length
if(t!==s)throw A.d(A.a_(a))}return!0},
W(a,b){var t,s,r
A.W(a).h("r(F.E)").a(b)
t=a.length
for(s=t,r=0;r<t;++r){if(!(r<s))return A.a(a,r)
if(b.$1(a[r]))return!0
s=a.length
if(t!==s)throw A.d(A.a_(a))}return!1},
ac(a,b,c){var t=A.W(a)
return new A.a2(a,t.D(c).h("1(F.E)").a(b),t.h("@<F.E>").D(c).h("a2<1,2>"))},
ab(a,b,c,d){var t,s,r,q
d.a(b)
A.W(a).D(d).h("1(1,F.E)").a(c)
t=a.length
for(s=t,r=b,q=0;q<t;++q){if(!(q<s))return A.a(a,q)
r=c.$2(r,a[q])
s=a.length
if(t!==s)throw A.d(A.a_(a))}return r},
I(a,b){return A.cb(a,0,A.di(b,"count",u.S),A.W(a).h("F.E"))},
n(a,b){var t
A.W(a).h("F.E").a(b)
t=a.length
this.su(a,t+1)
if(!(t<a.length))return A.a(a,t)
a[t]=b},
a0(a,b,c,d){var t,s
A.W(a).h("F.E?").a(d)
t=a.length
A.fI(b,c,t)
for(s=b;s<c;++s){if(!(s<t))return A.a(a,s)
a[s]=d}},
aV(a,b,c,d,e){var t,s,r,q,p,o
A.W(a).h("h<F.E>").a(d)
t=a.length
A.fI(b,c,t)
s=c-b
if(s===0)return
A.e2(e,"skipCount")
r=d.length
if(e+s>r)throw A.d(A.aD("Too few elements"))
if(e<b)for(q=s-1;q>=0;--q){p=b+q
o=e+q
if(!(o<r))return A.a(d,o)
o=d[o]
if(!(p<t))return A.a(a,p)
a[p]=o}else for(q=0;q<s;++q){p=b+q
o=e+q
if(!(o<r))return A.a(d,o)
o=d[o]
if(!(p<t))return A.a(a,p)
a[p]=o}},
an(a,b,c,d){return this.aV(a,b,c,d,0)},
L(a,b,c){A.W(a).h("h<F.E>").a(c)
this.an(a,b,b+c.length,c)},
m(a){return A.fE(a,"[","]")}}
A.E.prototype={
G(a,b){var t,s,r,q=A.k(this)
q.h("~(E.K,E.V)").a(b)
for(t=this.gO(),t=t.gv(t),q=q.h("E.V");t.l();){s=t.gt()
r=this.i(0,s)
b.$2(s,r==null?q.a(r):r)}},
ga9(){return this.gO().ac(0,new A.dW(this),A.k(this).h("w<E.K,E.V>"))},
aj(a,b,c,d){var t,s,r,q,p,o=A.k(this)
o.D(c).D(d).h("w<1,2>(E.K,E.V)").a(b)
t=A.C(c,d)
for(s=this.gO(),s=s.gv(s),o=o.h("E.V");s.l();){r=s.gt()
q=this.i(0,r)
p=b.$2(r,q==null?o.a(q):q)
t.p(0,p.a,p.b)}return t},
gu(a){var t=this.gO()
return t.gu(t)},
gH(a){var t=this.gO()
return t.gH(t)},
m(a){return A.dX(this)},
$iS:1}
A.dW.prototype={
$1(a){var t=this.a,s=A.k(t)
s.h("E.K").a(a)
t=t.i(0,a)
if(t==null)t=s.h("E.V").a(t)
return new A.w(a,t,s.h("w<E.K,E.V>"))},
$S(){return A.k(this.a).h("w<E.K,E.V>(E.K)")}}
A.dY.prototype={
$2(a,b){var t,s=this.a
if(!s.a)this.b.a+=", "
s.a=!1
s=this.b
t=A.n(a)
s.a=(s.a+=t)+": "
t=A.n(b)
s.a+=t},
$S:6}
A.ct.prototype={}
A.bu.prototype={
i(a,b){return this.a.i(0,b)},
G(a,b){this.a.G(0,this.$ti.h("~(1,2)").a(b))},
gH(a){return this.a.a===0},
gu(a){return this.a.a},
m(a){return A.dX(this.a)},
ga9(){var t=this.a
return new A.aa(t,A.k(t).h("aa<1,2>"))},
aj(a,b,c,d){return this.a.aj(0,this.$ti.D(c).D(d).h("w<1,2>(3,4)").a(b),c,d)},
$iS:1}
A.cd.prototype={}
A.aQ.prototype={
B(a,b){var t
for(t=J.av(A.k(this).h("h<1>").a(b));t.l();)this.n(0,t.gt())},
cM(a){var t
for(t=J.av(a);t.l();)this.aS(0,t.gt())},
m(a){return A.fE(this,"{","}")},
$iv:1,
$ih:1,
$iaP:1}
A.cm.prototype={}
A.bB.prototype={}
A.d8.prototype={
i(a,b){var t,s=this.b
if(s==null)return this.c.i(0,b)
else if(typeof b!="string")return null
else{t=s[b]
return typeof t=="undefined"?this.ca(b):t}},
gu(a){return this.b==null?this.c.a:this.ad().length},
gH(a){return this.gu(0)===0},
gO(){if(this.b==null){var t=this.c
return new A.a0(t,A.k(t).h("a0<1>"))}return new A.d9(this)},
G(a,b){var t,s,r,q,p=this
u.cA.a(b)
if(p.b==null)return p.c.G(0,b)
t=p.ad()
for(s=0;s<t.length;++s){r=t[s]
q=p.b[r]
if(typeof q=="undefined"){q=A.eY(p.a[r])
p.b[r]=q}b.$2(r,q)
if(t!==p.c)throw A.d(A.a_(p))}},
ad(){var t=u.bM.a(this.c)
if(t==null)t=this.c=A.b(Object.keys(this.a),u.s)
return t},
ca(a){var t
if(!Object.prototype.hasOwnProperty.call(this.a,a))return null
t=A.eY(this.a[a])
return this.b[a]=t}}
A.d9.prototype={
gu(a){return this.a.gu(0)},
K(a,b){var t=this.a
if(t.b==null)t=t.gO().K(0,b)
else{t=t.ad()
if(!(b>=0&&b<t.length))return A.a(t,b)
t=t[b]}return t},
gv(a){var t=this.a
if(t.b==null){t=t.gO()
t=t.gv(t)}else{t=t.ad()
t=new J.aW(t,t.length,A.D(t).h("aW<1>"))}return t}}
A.cD.prototype={}
A.cF.prototype={}
A.bZ.prototype={
m(a){var t=A.cH(this.a)
return(this.b!=null?"Converting object to an encodable object failed:":"Converting object did not return an encodable object:")+" "+t}}
A.cT.prototype={
m(a){return"Cyclic error in JSON stringify"}}
A.dR.prototype={
bt(a,b){var t=A.jY(a,this.gcn().a)
return t},
U(a,b){var t=A.j4(a,this.gcq().b,null)
return t},
gcq(){return B.a8},
gcn(){return B.a7}}
A.dT.prototype={}
A.dS.prototype={}
A.eG.prototype={
bG(a){var t,s,r,q,p,o,n=a.length
for(t=this.c,s=0,r=0;r<n;++r){q=a.charCodeAt(r)
if(q>92){if(q>=55296){p=q&64512
if(p===55296){o=r+1
o=!(o<n&&(a.charCodeAt(o)&64512)===56320)}else o=!1
if(!o)if(p===56320){p=r-1
p=!(p>=0&&(a.charCodeAt(p)&64512)===55296)}else p=!1
else p=!0
if(p){if(r>s)t.a+=B.j.a6(a,s,r)
s=r+1
p=A.T(92)
t.a+=p
p=A.T(117)
t.a+=p
p=A.T(100)
t.a+=p
p=q>>>8&15
p=A.T(p<10?48+p:87+p)
t.a+=p
p=q>>>4&15
p=A.T(p<10?48+p:87+p)
t.a+=p
p=q&15
p=A.T(p<10?48+p:87+p)
t.a+=p}}continue}if(q<32){if(r>s)t.a+=B.j.a6(a,s,r)
s=r+1
p=A.T(92)
t.a+=p
switch(q){case 8:p=A.T(98)
t.a+=p
break
case 9:p=A.T(116)
t.a+=p
break
case 10:p=A.T(110)
t.a+=p
break
case 12:p=A.T(102)
t.a+=p
break
case 13:p=A.T(114)
t.a+=p
break
default:p=A.T(117)
t.a+=p
p=A.T(48)
t.a=(t.a+=p)+p
p=q>>>4&15
p=A.T(p<10?48+p:87+p)
t.a+=p
p=q&15
p=A.T(p<10?48+p:87+p)
t.a+=p
break}}else if(q===34||q===92){if(r>s)t.a+=B.j.a6(a,s,r)
s=r+1
p=A.T(92)
t.a+=p
p=A.T(q)
t.a+=p}}if(s===0)t.a+=a
else if(s<n)t.a+=B.j.a6(a,s,n)},
aq(a){var t,s,r,q
for(t=this.a,s=t.length,r=0;r<s;++r){q=t[r]
if(a==null?q==null:a===q)throw A.d(new A.cT(a,null))}B.a.n(t,a)},
al(a){var t,s,r,q,p=this
if(p.bF(a))return
p.aq(a)
try{t=p.b.$1(a)
if(!p.bF(t)){r=A.hn(a,null,p.gbe())
throw A.d(r)}r=p.a
if(0>=r.length)return A.a(r,-1)
r.pop()}catch(q){s=A.cx(q)
r=A.hn(a,s,p.gbe())
throw A.d(r)}},
bF(a){var t,s,r=this
if(typeof a=="number"){if(!isFinite(a))return!1
r.c.a+=B.n.m(a)
return!0}else if(a===!0){r.c.a+="true"
return!0}else if(a===!1){r.c.a+="false"
return!0}else if(a==null){r.c.a+="null"
return!0}else if(typeof a=="string"){t=r.c
t.a+='"'
r.bG(a)
t.a+='"'
return!0}else if(u.j.b(a)){r.aq(a)
r.cR(a)
t=r.a
if(0>=t.length)return A.a(t,-1)
t.pop()
return!0}else if(u.eO.b(a)){r.aq(a)
s=r.cS(a)
t=r.a
if(0>=t.length)return A.a(t,-1)
t.pop()
return s}else return!1},
cR(a){var t,s=this.c
s.a+="["
if(J.iw(a)){if(0>=a.length)return A.a(a,0)
this.al(a[0])
for(t=1;t<a.length;++t){s.a+=","
this.al(a[t])}}s.a+="]"},
cS(a){var t,s,r,q,p,o,n=this,m={}
if(a.gH(a)){n.c.a+="{}"
return!0}t=a.gu(a)*2
s=A.a1(t,null,!1,u.X)
r=m.a=0
m.b=!0
a.G(0,new A.eH(m,s))
if(!m.b)return!1
q=n.c
q.a+="{"
for(p='"';r<t;r+=2,p=',"'){q.a+=p
n.bG(A.N(s[r]))
q.a+='":'
o=r+1
if(!(o<t))return A.a(s,o)
n.al(s[o])}q.a+="}"
return!0}}
A.eH.prototype={
$2(a,b){var t,s
if(typeof a!="string")this.a.b=!1
t=this.b
s=this.a
B.a.p(t,s.a++,a)
B.a.p(t,s.a++,b)},
$S:6}
A.eF.prototype={
gbe(){var t=this.c.a
return t.charCodeAt(0)==0?t:t}}
A.aY.prototype={
S(a,b){if(b==null)return!1
return b instanceof A.aY&&this.a===b.a},
gE(a){return B.f.gE(this.a)},
T(a,b){return B.f.T(this.a,u.d.a(b).a)},
m(a){var t,s,r,q,p,o=this.a,n=B.f.a3(o,36e8),m=o%36e8
if(o<0){n=0-n
o=0-m
t="-"}else{o=m
t=""}s=B.f.a3(o,6e7)
o%=6e7
r=s<10?"0":""
q=B.f.a3(o,1e6)
p=q<10?"0":""
return t+n+":"+r+s+":"+p+q+"."+B.j.cG(B.f.m(o%1e6),6,"0")},
$iag:1}
A.eC.prototype={
m(a){return this.aw()}}
A.B.prototype={}
A.cz.prototype={
m(a){var t=this.a
if(t!=null)return"Assertion failed: "+A.cH(t)
return"Assertion failed"}}
A.cc.prototype={}
A.an.prototype={
gaA(){return"Invalid argument"+(!this.a?"(s)":"")},
gaz(){return""},
m(a){var t=this,s=t.c,r=s==null?"":" ("+s+")",q=t.d,p=q==null?"":": "+A.n(q),o=t.gaA()+r+p
if(!t.a)return o
return o+t.gaz()+": "+A.cH(t.gaN())},
gaN(){return this.b}}
A.c6.prototype={
gaN(){return A.hO(this.b)},
gaA(){return"RangeError"},
gaz(){var t,s=this.e,r=this.f
if(s==null)t=r!=null?": Not less than or equal to "+A.n(r):""
else if(r==null)t=": Not greater than or equal to "+A.n(s)
else if(r>s)t=": Not in inclusive range "+A.n(s)+".."+A.n(r)
else t=r<s?": Valid value range is empty":": Only valid value is "+A.n(s)
return t}}
A.bT.prototype={
gaN(){return A.t(this.b)},
gaA(){return"RangeError"},
gaz(){if(A.t(this.b)<0)return": index must not be negative"
var t=this.f
if(t===0)return": no indices are valid"
return": index should be less than "+t},
gu(a){return this.f}}
A.ce.prototype={
m(a){return"Unsupported operation: "+this.a}}
A.d2.prototype={
m(a){return"UnimplementedError: "+this.a}}
A.c9.prototype={
m(a){return"Bad state: "+this.a}}
A.cE.prototype={
m(a){var t=this.a
if(t==null)return"Concurrent modification during iteration."
return"Concurrent modification during iteration: "+A.cH(t)+"."}}
A.cU.prototype={
m(a){return"Out of Memory"},
$iB:1}
A.c8.prototype={
m(a){return"Stack Overflow"},
$iB:1}
A.eD.prototype={
m(a){return"Exception: "+this.a}}
A.cK.prototype={
m(a){var t=this.a,s=""!==t?"FormatException: "+t:"FormatException"
return s}}
A.h.prototype={
ac(a,b,c){var t=A.k(this)
return A.iU(this,t.D(c).h("1(h.E)").a(b),t.h("h.E"),c)},
cL(a,b){var t,s
A.k(this).h("h.E(h.E,h.E)").a(b)
t=this.gv(this)
if(!t.l())throw A.d(A.bU())
s=t.gt()
while(t.l())s=b.$2(s,t.gt())
return s},
aP(a,b){var t,s,r=this.gv(this)
if(!r.l())return""
t=J.aV(r.gt())
if(!r.l())return t
if(b.length===0){s=t
do s+=J.aV(r.gt())
while(r.l())}else{s=t
do s=s+b+J.aV(r.gt())
while(r.l())}return s.charCodeAt(0)==0?s:s},
gu(a){var t,s=this.gv(this)
for(t=0;s.l();)++t
return t},
K(a,b){var t,s
A.e2(b,"index")
t=this.gv(this)
for(s=b;t.l();){if(s===0)return t.gt();--s}throw A.d(A.dO(b,b-s,this,null,"index"))},
m(a){return A.iO(this,"(",")")}}
A.cf.prototype={
K(a,b){var t=this.a
if(0>b||b>=t)A.m(A.dO(b,t,this,null,"index"))
return this.b.$1(b)},
gu(a){return this.a}}
A.w.prototype={
m(a){return"MapEntry("+A.n(this.a)+": "+A.n(this.b)+")"}}
A.c4.prototype={
gE(a){return A.A.prototype.gE.call(this,0)},
m(a){return"null"}}
A.A.prototype={$iA:1,
S(a,b){return this===b},
gE(a){return A.cW(this)},
m(a){return"Instance of '"+A.cX(this)+"'"},
gR(a){return A.kk(this)},
toString(){return this.m(this)}}
A.e7.prototype={
gbv(){var t,s=this.b
if(s==null)s=$.e1.$0()
t=s-this.a
if($.h1()===1e6)return t
return t*1000}}
A.bw.prototype={
gu(a){return this.a.length},
m(a){var t=this.a
return t.charCodeAt(0)==0?t:t},
$ij0:1}
A.cJ.prototype={
i(a,b){var t=!0
if(typeof b!="number")t=typeof b=="string"
if(t)A.hf(b)
return this.a.get(b)},
m(a){return"Expando:"+this.b}}
A.o.prototype={
a7(a){var t
if(typeof a=="number"){t=this.b.length
if(t===0)t=$.ac()
else t=new Float64Array(t)
return new A.o(a,t)}if(!(a instanceof A.o)||a.b.length!==this.b.length)throw A.d(A.u("Dual operands must have the same local dimension.",null))
return a},
bn(a,b){var t,s,r,q,p,o=this.b,n=o.length
if(n===0)t=$.ac()
else t=new Float64Array(n)
for(s=t.length,r=t.$flags|0,q=0;q<s;++q){if(!(q<n))return A.a(o,q)
p=o[q]
p=p===0?0:b*p
r&2&&A.q(t)
t[q]=p}return new A.o(a,t)},
j(a,b){var t,s,r,q,p,o,n,m,l=this.a7(b),k=this.b,j=k.length
if(j===0)t=$.ac()
else t=new Float64Array(j)
for(s=t.length,r=l.b,q=r.length,p=t.$flags|0,o=0;o<s;++o){if(!(o<j))return A.a(k,o)
n=k[o]
if(!(o<q))return A.a(r,o)
m=r[o]
p&2&&A.q(t)
t[o]=n+m}return new A.o(this.a+l.a,t)},
q(a,b){var t,s,r,q,p,o,n,m,l=this.a7(b),k=this.b,j=k.length
if(j===0)t=$.ac()
else t=new Float64Array(j)
for(s=t.length,r=l.b,q=r.length,p=t.$flags|0,o=0;o<s;++o){if(!(o<j))return A.a(k,o)
n=k[o]
if(!(o<q))return A.a(r,o)
m=r[o]
p&2&&A.q(t)
t[o]=n-m}return new A.o(this.a-l.a,t)},
k(a,b){var t,s,r,q,p,o,n,m,l,k,j=this.a7(b),i=this.b,h=i.length
if(h===0)t=$.ac()
else t=new Float64Array(h)
for(s=t.length,r=j.a,q=this.a,p=j.b,o=p.length,n=t.$flags|0,m=0;m<s;++m){if(!(m<h))return A.a(i,m)
l=i[m]
if(!(m<o))return A.a(p,m)
k=p[m]
n&2&&A.q(t)
t[m]=l*r+q*k}return new A.o(q*r,t)},
aT(a,b){var t,s,r,q,p,o,n,m,l=this.a7(b),k=l.a,j=this.a/k,i=this.b,h=i.length
if(h===0)t=$.ac()
else t=new Float64Array(h)
for(s=t.length,r=l.b,q=r.length,p=t.$flags|0,o=0;o<s;++o){if(!(o<h))return A.a(i,o)
n=i[o]
if(!(o<q))return A.a(r,o)
m=r[o]
p&2&&A.q(t)
t[o]=(n-j*m)/k}return new A.o(j,t)},
br(a1){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b=this.a7(a1),a=this.b,a0=a.length
if(a0===0)t=$.ac()
else t=new Float64Array(a0)
s=this.a
r=b.a
q=Math.max(Math.abs(s),Math.abs(r))
if(q===0||!isFinite(q))throw A.d(A.aD("atan2 requires finite coordinates away from the origin."))
p=r/q
o=s/q
n=p*p+o*o
for(m=t.length,l=t.$flags|0,k=b.b,j=k.length,i=0;i<m;++i){if(!(i<a0))return A.a(a,i)
h=a[i]
if(!(i<j))return A.a(k,i)
g=k[i]
f=Math.max(Math.abs(h),Math.abs(g))
if(f===0)continue
e=(p*(h/f)-o*(g/f))/n
d=f/q
if(d==1/0||d==-1/0)c=e*f/q
else c=d===0?e/q*f:e*d
l&2&&A.q(t)
t[i]=c}return new A.o(Math.atan2(s,r),t)},
bC(a){var t,s=this
if(a===0){t=s.b.length
if(t===0)t=$.ac()
else t=new Float64Array(t)
return new A.o(1,t)}if(a===1)return s
t=s.a
return s.bn(Math.pow(t,a),a*Math.pow(t,a-1))},
m(a){return"Dual("+A.n(this.a)+", "+A.n(this.b)+")"}}
A.e4.prototype={
bQ(a,b,c,d,e){var t,s,r,q,p=this,o=p.a,n=!0,m=p.c,l=m.length
if(l===o+1){t=p.e.length
if(p.d.length===t){if(0>=l)return A.a(m,0)
n=m[0]!==0||B.D.gai(m)!==t}}if(n)throw A.d(A.u("Invalid sparse Jacobian dimensions.",null))
for(n=p.c,m=n.length,s=0;s<o;){if(!(s<m))return A.a(n,s)
l=n[s];++s
if(!(s<m))return A.a(n,s)
if(l>n[s])throw A.d(A.u("Sparse row offsets must be nondecreasing.",null))}for(o=p.d,n=o.length,m=p.b,r=0;r<n;++r){q=o[r]
if(q<0||q>=m)throw A.d(A.u("Sparse Jacobian column out of range.",null))}},
a1(a,b){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e=this
for(t=e.a,s=b.$flags|0,r=e.c,q=r.length,p=e.e,o=p.length,n=e.d,m=n.length,l=a.length,k=0;k<t;k=i){if(!(k<q))return A.a(r,k)
j=r[k]
i=k+1
if(!(i<q))return A.a(r,i)
h=0
for(;j<r[i];++j){if(!(j>=0&&j<o))return A.a(p,j)
g=p[j]
if(!(j<m))return A.a(n,j)
f=n[j]
if(!(f>=0&&f<l))return A.a(a,f)
h+=g*a[f]}s&2&&A.q(b)
if(!(k<b.length))return A.a(b,k)
b[k]=h}},
Y(a,b){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c=this
B.d.a0(b,0,c.b,0)
for(t=c.a,s=c.c,r=s.length,q=c.d,p=q.length,o=b.length,n=c.e,m=n.length,l=a.length,k=b.$flags|0,j=0;j<t;j=h){if(!(j<r))return A.a(s,j)
i=s[j]
h=j+1
if(!(h<r))return A.a(s,h)
for(;i<s[h];++i){if(!(i>=0&&i<p))return A.a(q,i)
g=q[i]
if(!(g>=0&&g<o))return A.a(b,g)
f=b[g]
if(!(i<m))return A.a(n,i)
e=n[i]
if(!(j<l))return A.a(a,j)
d=a[j]
k&2&&A.q(b)
b[g]=f+e*d}}},
bA(a){var t,s,r,q,p,o,n,m,l,k
B.d.a0(a,0,this.b,0)
for(t=this.e,s=t.length,r=this.d,q=r.length,p=a.length,o=a.$flags|0,n=0;n<s;++n){if(!(n<q))return A.a(r,n)
m=r[n]
if(!(m>=0&&m<p))return A.a(a,m)
l=a[m]
k=t[n]
o&2&&A.q(a)
a[m]=l+k*k}},
cN(){var t,s,r,q,p,o,n,m,l,k,j,i,h,g=this,f=g.a,e=g.b,d=f*e,c=new Float64Array(d)
for(t=g.c,s=t.length,r=g.d,q=r.length,p=g.e,o=p.length,n=0;n<f;n=l){if(!(n<s))return A.a(t,n)
m=t[n]
l=n+1
if(!(l<s))return A.a(t,l)
k=n*e
for(;m<t[l];++m){if(!(m>=0&&m<q))return A.a(r,m)
j=k+r[m]
if(!(j>=0&&j<d))return A.a(c,j)
i=c[j]
if(!(m<o))return A.a(p,m)
h=p[m]
if(!(j<d))return A.a(c,j)
c[j]=i+h}}return c}}
A.ao.prototype={
aw(){return"GeometryLinearStatus."+this.b}}
A.L.prototype={}
A.cG.prototype={
a4(a8,a9,b0,b1,b2,b3,b4){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1,a2,a3,a4,a5,a6,a7
u.F.a(b4)
t=a8.b
s=a8.a
r=s+t
q=r*t
p=new Float64Array(q)
o=new Float64Array(r)
for(n=a8.c,m=n.length,l=a8.d,k=l.length,j=a8.e,i=j.length,h=a9.length,g=0;g<s;g=d){if(!(g<h))return A.a(a9,g)
f=a9[g]
if(!(g<r))return A.a(o,g)
o[g]=-f
if(!(g<m))return A.a(n,g)
e=n[g]
d=g+1
if(!(d<m))return A.a(n,d)
f=g*t
for(;e<n[d];++e){if(!(e>=0&&e<k))return A.a(l,e)
c=f+l[e]
if(!(c>=0&&c<q))return A.a(p,c)
b=p[c]
if(!(e<i))return A.a(j,e)
a=j[e]
if(!(c<q))return A.a(p,c)
p[c]=b+a}}for(n=b1.length,a0=0;a0<t;++a0){m=(s+a0)*t+a0
if(!(a0<n))return A.a(b1,a0)
l=Math.sqrt(b0*b1[a0])
if(!(m<q))return A.a(p,m)
p[m]=l}a1=A.fQ(p,r,t,o,1e-14,b4,b2)
if(a1.c)return new A.L(B.l,new Float64Array(t),a1.a,1/0)
if(a1.e)return new A.L(B.k,new Float64Array(t),a1.a,1/0)
if(!a1.d||a1.a<t)return new A.L(B.c,new Float64Array(t),a1.a,1/0)
a2=new Float64Array(t)
for(a3=t-1;a3>=0;--a3){if(!(a3<r))return A.a(o,a3)
a4=o[a3]
for(a5=a3+1,s=a3*t;a5<t;++a5){n=s+a5
if(!(n>=0&&n<q))return A.a(p,n)
a4-=p[n]*a2[a5]}s+=a3
if(!(s>=0&&s<q))return A.a(p,s)
s=p[s]
if(!(a3<t))return A.a(a2,a3)
a2[a3]=a4/s}a6=new Float64Array(t)
for(s=a1.b,q=s.length,a3=0;a3<t;++a3){if(!(a3<q))return A.a(s,a3)
n=s[a3]
m=a2[a3]
if(!(n>=0&&n<t))return A.a(a6,n)
a6[n]=m}a7=A.dg(a8,a9,b1,b0,a6,null)
return new A.L(isFinite(a7)&&a7<=Math.max(b3,1e-10)?B.e:B.c,a6,t,a7)},
$ibl:1}
A.cZ.prototype={
a4(a5,a6,a7,a8,a9,b0,b1){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1,a2,a3,a4
u.F.a(b1)
t=a5.b
s=new Float64Array(t)
r=new Float64Array(t)
a5.Y(a6,r)
for(q=0;q<t;++q){p=r[q]
if(!(q<t))return A.a(r,q)
r[q]=-p}o=A.V(r)
if(!isFinite(o))return new A.L(B.c,s,0,1/0)
if(o===0)return new A.L(B.e,s,0,0)
n=new Float64Array(t)
a5.bA(n)
m=new Float64Array(t)
l=new Float64Array(t)
k=new Float64Array(t)
p=a5.a
j=new Float64Array(p)
for(i=a8.length,h=0,q=0;q<t;++q){g=n[q]
if(!(q<i))return A.a(a8,q)
f=a8[q]
if(!(q<t))return A.a(n,q)
n[q]=g+a7*f
g=n[q]
if(!isFinite(g)||g<=0)return new A.L(B.c,s,0,1/0)
f=r[q]
if(!(q<t))return A.a(m,q)
m[q]=f/g
g=m[q]
if(!(q<t))return A.a(l,q)
l[q]=g
h+=r[q]*m[q]}for(g=a6.length,e=1,d=0;d<a9;++d){f=b1.$0()
if(f==null?!1:f)return new A.L(B.l,s,d,e)
a5.a1(l,j)
a5.Y(j,k)
for(c=0,q=0;q<t;++q){f=k[q]
if(!(q<i))return A.a(a8,q)
b=a8[q]
a=l[q]
if(!(q<t))return A.a(k,q)
k[q]=f+a7*b*a
c+=l[q]*k[q]}if(!isFinite(c)||c<=0||!isFinite(h))return new A.L(B.c,s,d,e)
a0=h/c
for(q=0;q<t;++q){f=s[q]
b=l[q]
if(!(q<t))return A.a(s,q)
s[q]=f+a0*b
b=r[q]
f=k[q]
if(!(q<t))return A.a(r,q)
r[q]=b-a0*f}e=A.V(r)/o
if(!isFinite(e))return new A.L(B.c,s,d+1,e)
a1=0
if(e<=b0){e=A.dg(a5,a6,a8,a7,s,null)
if(e<=b0)return new A.L(B.e,s,d+1,e)
a5.a1(s,j)
for(a2=0;a2<p;++a2){f=j[a2]
if(!(a2<g))return A.a(a6,a2)
b=a6[a2]
if(!(a2<p))return A.a(j,a2)
j[a2]=f+b}a5.Y(j,r)
for(h=a1,q=0;q<t;++q){f=r[q]
if(!(q<i))return A.a(a8,q)
b=a8[q]
a=s[q]
if(!(q<t))return A.a(r,q)
r[q]=-f-a7*b*a
a=r[q]
b=n[q]
if(!(q<t))return A.a(m,q)
m[q]=a/b
b=m[q]
if(!(q<t))return A.a(l,q)
l[q]=b
h+=r[q]*m[q]}continue}for(a3=a1,q=0;q<t;++q){f=r[q]
b=n[q]
if(!(q<t))return A.a(m,q)
m[q]=f/b
a3+=r[q]*m[q]}a4=a3/h
for(q=0;q<t;++q){f=m[q]
b=l[q]
if(!(q<t))return A.a(l,q)
l[q]=f+a4*b}h=a3}e=A.dg(a5,a6,a8,a7,s,null)
return new A.L(e<=b0?B.e:B.k,s,d,e)},
$ibl:1}
A.cy.prototype={
a4(a,b,c,d,e,f,g){var t,s,r,q,p,o
u.F.a(g)
t=a.b
if(t<=64&&(a.a+t)*t<=262144)return B.J.a4(a,b,c,d,e,f,g)
s=0
if(t>=256){t=a.e.length
r=t>625e3?2e7:t*32
q=B.T.bW(a,b,c,d,e,r,f,g)
if(q!=null){t=q.a
p=!0
if(t!==B.e)if(t!==B.l)t=t===B.c&&q.c===0
else t=p
else t=p
if(t)return q
s=q.c
if(s>=e)return new A.L(B.k,q.b,s,q.d)}}o=B.S.a4(a,b,c,d,e-s,f,g)
return s===0?o:new A.L(o.a,o.b,s+o.c,o.d)},
$ibl:1}
A.dK.prototype={}
A.b_.prototype={}
A.fj.prototype={
$4(a,b,c,d){var t,s,r=this,q=new Float64Array(r.a)
r.b.a1(a,q)
t=r.c
s=t===0?A.V(q):A.V(q)/t
if(c===B.e)t=!isFinite(s)||s>Math.max(1e-12,r.d*10)
else t=!1
return new A.b_(t?B.c:c,a)},
$3(a,b,c){return this.$4(a,b,c,null)},
$S:15}
A.fk.prototype={
$1(a){var t,s,r,q,p,o,n,m,l,k,j,i,h=this,g=h.a,f=g.length
if(!(a>=0&&a<f))return A.a(g,a)
t=g[a]
for(s=a+1,r=h.b,q=h.c,p=h.d,o=q.length,n=s,m=t,l=1;n<r;++n){k=n*p+a
if(!(k>=0&&k<o))return A.a(q,k)
j=q[k]
l+=j*j
if(!(n<f))return A.a(g,n)
m+=j*g[n]}m*=2/l
g.$flags&2&&A.q(g)
g[a]=t-m
for(;s<r;++s){if(!(s<f))return A.a(g,s)
k=g[s]
i=s*p+a
if(!(i>=0&&i<o))return A.a(q,i)
g[s]=k-q[i]*m}},
$S:17}
A.cl.prototype={}
A.f3.prototype={
$3$cancelled$finite$iterationLimit(a,b,c){var t=this.a
return new A.cl(t.a,this.b,a,b,c,t.d,t.c,t.b)},
$0(){return this.$3$cancelled$finite$iterationLimit(!1,!0,!1)},
$1$cancelled(a){return this.$3$cancelled$finite$iterationLimit(a,!0,!1)},
$1$iterationLimit(a){return this.$3$cancelled$finite$iterationLimit(!1,!0,a)},
$1$finite(a){return this.$3$cancelled$finite$iterationLimit(!1,a,!1)},
$S:18}
A.f2.prototype={
$2(a,b){var t,s,r,q,p,o,n,m,l,k,j=this,i=j.a;++i.d
for(t=j.b,s=j.c,r=j.d,q=s.length,p=a,o=0,n=1;p<t;++p){++i.c
m=p*r+b
if(!(m<q))return A.a(s,m)
l=Math.abs(s[m])
if(!isFinite(l))return l
if(l===0)continue
if(o<l){k=o/l
n=1+n*k*k
o=l}else{k=l/o
n+=k*k}}return o===0?0:o*Math.sqrt(n)},
$S:19}
A.d_.prototype={
bW(e0,e1,e2,e3,e4,e5,e6,e7){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1,a2,a3,a4,a5,a6,a7,a8,a9,b0,b1,b2,b3,b4,b5,b6,b7,b8,b9,c0,c1,c2,c3,c4,c5,c6,c7,c8,c9,d0,d1,d2,d3,d4,d5,d6,d7,d8=null,d9={}
u.F.a(e7)
t=e0.b
d1=e1.length
d2=e0.a
d3=!0
if(d1===d2)if(e3.length===t)if(isFinite(e6))d3=e6<=0
if(d3)throw A.d(A.u("Invalid sparse LDLT arguments or resource limits.",d8))
s=new A.de(e7)
d9.a=0
d9.b=1/0
d9.c=null
r=new A.e5(d9,t)
try{s.af()
if(e4===0){d1=r.$1(B.k)
return d1}d3=t
if(typeof d3!=="number")return d3.V()
if(!(d3>4096)){d3=t
if(typeof d3!=="number")return d3.V()
d3=d3>262144}else d3=!0
if(d3)return d8
if(!isFinite(e2)||e2<0){d1=r.$1(B.c)
return d1}for(d4=0;d4<d1;++d4){q=e1[d4]
d3=s
d5=++d3.b
if(d5>=256){d3.b=0
d3=d3.a.$0()
if(d3==null?!1:d3)A.m(B.b)}if(!isFinite(q)){d1=r.$1(B.c)
return d1}}for(d1=e3.length,d4=0;d4<d1;++d4){p=e3[d4]
d3=s
d5=++d3.b
if(d5>=256){d3.b=0
d3=d3.a.$0()
if(d3==null?!1:d3)A.m(B.b)}if(isFinite(p)){d3=p
if(typeof d3!=="number")return d3.A()
d3=d3<0}else d3=!0
if(d3){d1=r.$1(B.c)
return d1}}o=e0.c
n=e0.d
m=e0.e
if(J.y(o)!==d2+1||J.y(n)!==J.y(m)||J.c(o,0)!==0||J.ix(o)!==J.y(m)){d1=A.u("Invalid current sparse Jacobian dimensions.",d8)
throw A.d(d1)}l=0
k=0
for(;;){d3=k
if(typeof d3!=="number")return d3.A()
if(!(d3<d2))break
d3=s
d5=++d3.b
if(d5>=256){d3.b=0
d3=d3.a.$0()
if(d3==null?!1:d3)A.m(B.b)}j=J.c(o,k)
d3=k
if(typeof d3!=="number")return d3.j()
i=J.c(o,d3+1)
d3=j
if(typeof d3!=="number")return d3.A()
d5=!0
if(!(d3<0)){d3=j
d6=i
if(typeof d3!=="number")return d3.V()
if(typeof d6!=="number")return A.z(d6)
if(!(d3>d6)){d3=i
d5=J.y(m)
if(typeof d3!=="number")return d3.V()
d5=d3>d5
d3=d5}else d3=d5}else d3=d5
if(d3){d1=A.u("Invalid current sparse row offsets.",d8)
throw A.d(d1)}d3=i
d5=j
if(typeof d3!=="number")return d3.q()
if(typeof d5!=="number")return A.z(d5)
h=d3-d5
if(!J.O(h,0)){d3=h
d5=l
if(typeof d5!=="number")return A.z(d5)
d6=h
if(typeof d6!=="number")return A.z(d6)
d6=B.n.b1(4e6-d5,d6)
if(typeof d3!=="number")return d3.V()
d6=d3>d6
d3=d6}else d3=!1
if(d3)return d8
d3=l
d5=h
d6=h
if(typeof d5!=="number")return d5.k()
if(typeof d6!=="number")return A.z(d6)
if(typeof d3!=="number")return d3.j()
l=d3+d5*d6
d3=k
if(typeof d3!=="number")return d3.j()
k=d3+1}if(d2>2e7||J.y(m)>2e7-d2)return d8
g=0
for(;;){d3=g
d5=J.y(m)
if(typeof d3!=="number")return d3.A()
if(!(d3<d5))break
d3=s
d5=++d3.b
if(d5>=256){d3.b=0
d3=d3.a.$0()
if(d3==null?!1:d3)A.m(B.b)}if(J.c(n,g)>=0){d3=J.c(n,g)
d5=t
if(typeof d5!=="number")return A.z(d5)
d5=d3>=d5
d3=d5}else d3=!0
if(d3){d1=A.u("Current sparse column index out of range.",d8)
throw A.d(d1)}if(!isFinite(J.c(m,g))){d1=r.$1(B.c)
return d1}d3=g
if(typeof d3!=="number")return d3.j()
g=d3+1}s.af()
d3=l
d5=e5==null?2e7:Math.min(2e7,e5)
f=this.c7(e0,d3,d5,s)
if(f==null)return d8
d9.c=new Float64Array(t)
e=new Float64Array(t)
d=0
for(;;){d3=d
if(typeof d3!=="number")return d3.A()
if(!(d3<d2))break
d3=s.a.$0()
if(d3==null?!1:d3)A.m(B.b)
c=B.a.i(f.c,d)
for(;;){d3=c
d5=f.c
d6=d
if(typeof d6!=="number")return d6.j();++d6
if(d6>>>0!==d6||d6>=d5.length)return A.a(d5,d6)
d6=d5[d6]
if(typeof d3!=="number")return d3.A()
if(!(d3<d6))break
d3=s
d5=++d3.b
if(d5>=256){d3.b=0
d3=d3.a.$0()
if(d3==null?!1:d3)A.m(B.b)}d3=f.f
d5=B.a.i(f.d,c)
if(!(d5>=0&&d5<d3.length))return A.a(d3,d5)
d5=d3[d5]
J.a7(e,d5,J.c(e,d5)-J.c(m,c)*B.d.i(e1,d))
d3=c
if(typeof d3!=="number")return d3.j()
c=d3+1}d3=d
if(typeof d3!=="number")return d3.j()
d=d3+1}b=A.V(e)
if(!isFinite(b)){d1=r.$1(B.c)
return d1}if(J.O(b,0)){d9.b=A.dg(e0,e1,e3,e2,d9.c,s.gbD())
s.af()
d1=d9.b
d1=isFinite(d1)&&d1<=e6?B.e:B.c
d1=r.$1(d1)
return d1}d9.a=1
d3=f.y
a=new Float64Array(d3)
a0=0
for(;;){d3=a0
if(typeof d3!=="number")return d3.A()
if(!(d3<d2))break
d3=s.a.$0()
if(d3==null?!1:d3)A.m(B.b)
a1=B.a.i(f.c,a0)
d3=f.c
d5=a0
if(typeof d5!=="number")return d5.j();++d5
if(d5>>>0!==d5||d5>=d3.length)return A.a(d3,d5)
a2=d3[d5]
a3=a1
for(;;){d3=a3
d5=a2
if(typeof d3!=="number")return d3.A()
if(typeof d5!=="number")return A.z(d5)
if(!(d3<d5))break
d3=f.f
d5=B.a.i(f.d,a3)
if(!(d5>=0&&d5<d3.length))return A.a(d3,d5)
a4=d3[d5]
a5=J.c(m,a3)
a6=a1
for(;;){d3=a6
d5=a2
if(typeof d3!=="number")return d3.A()
if(typeof d5!=="number")return A.z(d5)
if(!(d3<d5))break
A:{d3=s
d5=++d3.b
if(d5>=256){d3.b=0
d3=d3.a.$0()
if(d3==null?!1:d3)A.m(B.b)}d3=f.f
d5=B.a.i(f.d,a6)
if(!(d5>=0&&d5<d3.length))return A.a(d3,d5)
a7=d3[d5]
d3=a4
d5=a7
if(typeof d3!=="number")return d3.A()
if(typeof d5!=="number")return A.z(d5)
if(d3<d5)break A
d3=B.a.i(f.x,a7).i(0,a4)
d3.toString
a8=d3
d3=J.c(a,a8)
d5=a5
d6=J.c(m,a6)
if(typeof d5!=="number")return d5.k()
a9=d3+d5*d6
if(!isFinite(a9)){d1=r.$1(B.c)
return d1}J.a7(a,a8,a9)}d3=a6
if(typeof d3!=="number")return d3.j()
a6=d3+1}d3=a3
if(typeof d3!=="number")return d3.j()
a3=d3+1}d3=a0
if(typeof d3!=="number")return d3.j()
a0=d3+1}b0=0
for(;;){d2=b0
d3=t
if(typeof d2!=="number")return d2.A()
if(typeof d3!=="number")return A.z(d3)
if(!(d2<d3))break
d2=s
d3=++d2.b
if(d3>=256){d2.b=0
d2=d2.a.$0()
if(d2==null?!1:d2)A.m(B.b)}b1=B.a.i(f.w,b0)
d2=J.c(a,b1)
d3=B.a.i(f.e,b0)
if(!(d3>=0&&d3<d1))return A.a(e3,d3)
b2=d2+e2*e3[d3]
if(!isFinite(b2)){d1=r.$1(B.c)
return d1}J.a7(a,b1,b2)
d2=b0
if(typeof d2!=="number")return d2.j()
b0=d2+1}b3=new Float64Array(t)
b4=0
for(;;){d1=b4
d2=t
if(typeof d1!=="number")return d1.A()
if(typeof d2!=="number")return A.z(d2)
if(!(d1<d2))break
d1=s.a.$0()
if(d1==null?!1:d1)A.m(B.b)
b5=B.a.i(f.r,b4)
b6=B.a.i(f.w,b4)
b7=J.c(a,b6)
if(isFinite(b7)){d1=b7
if(typeof d1!=="number")return d1.cV()
d1=d1<=0}else d1=!0
if(d1){d1=r.$1(B.c)
return d1}J.a7(b3,b4,b7)
b8=1
for(;;){d1=b8
d2=J.y(b5)
if(typeof d1!=="number")return d1.A()
if(!(d1<d2))break
d1=s
d2=++d1.b
if(d2>=256){d1.b=0
d1=d1.a.$0()
if(d1==null?!1:d1)A.m(B.b)}d1=b6
d2=b8
if(typeof d1!=="number")return d1.j()
if(typeof d2!=="number")return A.z(d2)
d2=d1+d2
d1=J.c(a,d2)
d3=b7
if(typeof d3!=="number")return A.z(d3)
J.a7(a,d2,d1/d3)
d1=b6
d2=b8
if(typeof d1!=="number")return d1.j()
if(typeof d2!=="number")return A.z(d2)
if(!isFinite(J.c(a,d1+d2))){d1=r.$1(B.c)
return d1}d1=b8
if(typeof d1!=="number")return d1.j()
b8=d1+1}b9=1
for(;;){d1=b9
d2=J.y(b5)
if(typeof d1!=="number")return d1.A()
if(!(d1<d2))break
d1=f.x
d2=J.c(b5,b9)
if(!(d2>=0&&d2<d1.length))return A.a(d1,d2)
c0=d1[d2]
d2=b6
d1=b9
if(typeof d2!=="number")return d2.j()
if(typeof d1!=="number")return A.z(d1)
d1=J.c(a,d2+d1)
d2=b7
if(typeof d2!=="number")return A.z(d2)
c1=d1*d2
c2=b9
for(;;){d1=c2
d2=J.y(b5)
if(typeof d1!=="number")return d1.A()
if(!(d1<d2))break
d1=s
d2=++d1.b
if(d2>=256){d1.b=0
d1=d1.a.$0()
if(d1==null?!1:d1)A.m(B.b)}d1=J.c(c0,J.c(b5,c2))
d1.toString
c3=d1
d1=J.c(a,c3)
d2=c1
d3=b6
d5=c2
if(typeof d3!=="number")return d3.j()
if(typeof d5!=="number")return A.z(d5)
d5=J.c(a,d3+d5)
if(typeof d2!=="number")return d2.k()
c4=d1-d2*d5
if(!isFinite(c4)){d1=r.$1(B.c)
return d1}J.a7(a,c3,c4)
d1=c2
if(typeof d1!=="number")return d1.j()
c2=d1+1}d1=b9
if(typeof d1!=="number")return d1.j()
b9=d1+1}d1=b4
if(typeof d1!=="number")return d1.j()
b4=d1+1}c5=A.i1(f,a,b3,e,s)
c6=0
for(;;){d1=c6
d2=t
if(typeof d1!=="number")return d1.A()
if(typeof d2!=="number")return A.z(d2)
if(!(d1<d2))break
d1=s
d2=++d1.b
if(d2>=256){d1.b=0
d1=d1.a.$0()
if(d1==null?!1:d1)A.m(B.b)}d1=d9.c
d2=B.a.i(f.e,c6)
d3=J.c(c5,c6)
d1.$flags&2&&A.q(d1)
if(!(d2>=0&&d2<d1.length))return A.a(d1,d2)
d1[d2]=d3
d1=c6
if(typeof d1!=="number")return d1.j()
c6=d1+1}c7=0
for(;;){d1=s.a.$0()
if(d1==null?!1:d1)A.m(B.b)
d9.b=A.dg(e0,e1,e3,e2,d9.c,s.gbD())
d1=s.a.$0()
if(d1==null?!1:d1)A.m(B.b)
d1=d9.b
if(!isFinite(d1)){d1=r.$1(B.c)
return d1}if(d1<=e6){d1=r.$1(B.e)
return d1}if(d9.a>=e4){d1=r.$1(B.k)
return d1}if(J.O(c7,2)){d1=r.$1(B.c)
return d1}++d9.a
c8=A.k2(e0,f,e1,e3,e2,d9.c,s)
c5=A.i1(f,a,b3,c8,s)
c9=0
for(;;){d1=c9
d2=t
if(typeof d1!=="number")return d1.A()
if(typeof d2!=="number")return A.z(d2)
if(!(d1<d2))break
d1=s
d2=++d1.b
if(d2>=256){d1.b=0
d1=d1.a.$0()
if(d1==null?!1:d1)A.m(B.b)}d0=B.a.i(f.e,c9)
d1=d9.c
B.d.p(d1,d0,B.d.i(d1,d0)+J.c(c5,c9))
if(!isFinite(B.d.i(d9.c,d0))){d1=r.$1(B.c)
return d1}d1=c9
if(typeof d1!=="number")return d1.j()
c9=d1+1}d1=c7
if(typeof d1!=="number")return d1.j()
c7=d1+1}}catch(d7){d1=A.cx(d7)
if(d1 instanceof A.dc)return r.$1(B.l)
else if(d1 instanceof A.dd)return r.$1(B.c)
else throw d7}},
c7(a,b,c,d){var t,s,r,q,p=$.h0()
A.iL(a)
s=p.a.get(a)
if(s!=null&&s.cD(a,d)){if(s instanceof A.co)return s.y<=262144&&s.z<=2e7&&s.Q<=c&&s.as<=4e6?s:null
if(s instanceof A.cn&&s.e===4096&&s.f===262144&&s.r===2e7&&s.w===c&&s.x===4e6)return null}t=null
try{t=this.bZ(a,b,c,d)}catch(r){if(A.cx(r) instanceof A.df)t=null
else throw r}p=$.h0()
q=t
if(q==null){q=u.S
q=new A.cn(4096,262144,2e7,c,4e6,a.a,a.b,A.x(a.c,q),A.x(a.d,q))}p.$ti.h("1?").a(q)
p.a.set(a,q)
return t},
bZ(d7,d8,d9,e0){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1,a2,a3,a4,a5,a6,a7,a8,a9,b0,b1,b2,b3,b4,b5,b6,b7,b8,b9,c0,c1,c2,c3,c4,c5,c6,c7,c8,c9,d0,d1,d2=null,d3={},d4=d7.b,d5=new A.eT(2e7),d6=d7.a
if(!d5.I(0,d6+d7.e.length))return d2
t=u.S
s=A.x(d7.c,t)
r=A.x(d7.d,t)
q=J.aL(d4,u.f)
for(p=0;p<d4;++p)q[p]=A.bs(t)
d3.a=d4
o=new A.e6(d3,this,q)
for(n=s.length,m=r.length,l=e0.a,k=0;k<d6;){j=l.$0()
if(j==null?!1:j)A.m(B.b)
if(!(k<n))return A.a(s,k)
i=s[k];++k
if(!(k<n))return A.a(s,k)
for(;i<s[k];i=h)for(h=i+1,g=h;g<s[k];++g){j=++e0.b
if(j>=256){e0.b=0
j=l.$0()
if(j==null?!1:j)A.m(B.b)}if(!d5.I(0,1))return d2
if(!(i>=0&&i<m))return A.a(r,i)
j=r[i]
if(!(g>=0&&g<m))return A.a(r,g)
if(!o.$2(j,r[g]))return d2}}if(d4>=256){f=new A.eS(d5,e0)
f.bS(q,d5,e0)}else f=d2
n=f==null
if(n){e=J.aL(d4,t)
for(d=0;d<d4;d=c){c=d+1
e[d]=c}b=e}else b=B.x
a=A.a1(d4,0,!1,t)
a0=A.a1(d4,0,!1,t)
m=u.x
a1=A.b([],m)
for(a2=d4+1,j=!n,a3=0,a4=0,a5=0;a5<d4;++a5){a6=l.$0()
if(a6==null?!1:a6)A.m(B.b)
a7=-1
if(j){if(!f.a.I(0,1))A.m(B.r)
a6=f.b
a8=++a6.b
if(a8>=256){a6.b=0
a6=a6.a.$0()
if(a6==null?!1:a6)A.m(B.b)}a6=f.c
a6===$&&A.X()
d=B.a.gaL(a6)
if(0>=a6.length)return A.a(a6,-1)
a9=a6.pop()
a8=f.d
a8===$&&A.X()
B.a.p(a8,d,-1)
if(a6.length!==0){B.a.p(a6,0,a9)
B.a.p(a8,a9,0)
f.av(0)}if(!(d<q.length))return A.a(q,d)
b0=q[d].a
b1=d}else{if(!d5.I(0,d4-a5))return d2
b2=a3
b0=a2
b1=-1
b3=-1
while(b2<d4){a6=++e0.b
if(a6>=256){e0.b=0
a6=l.$0()
if(a6==null?!1:a6)A.m(B.b)}if(!(b2>=0&&b2<q.length))return A.a(q,b2)
b4=q[b2].a
if(b4<b0){b0=b4
a7=b3
b1=b2}if(!(b2<b.length))return A.a(b,b2)
b5=b[b2]
b3=b2
b2=b5}}if(!(b1>=0&&b1<q.length))return A.a(q,b1)
a6=q[b1]
b6=A.M(a6,A.k(a6).c)
B.a.aY(b6)
a6=(b0&1)===0
b7=a6?B.f.a3(b0,2):b0
b8=b0+1
b8=a6?b8:B.f.a3(b8,2)
if(b7!==0&&b8>B.f.b1(d9-a4,b7))return d2
a4+=b7*b8
if(!d5.I(0,b0))return d2
B.a.p(a,a5,b1)
B.a.p(a0,b1,a5)
B.a.n(a1,b6)
if(n){a6=b.length
if(a7<0){if(!(b1<a6))return A.a(b,b1)
a3=b[b1]}else{if(!(b1<a6))return A.a(b,b1)
a8=b[b1]
b.$flags&2&&A.q(b)
if(!(a7<a6))return A.a(b,a7)
b[a7]=a8}}for(i=0;a6=b6.length,i<a6;i=h){a6=++e0.b
if(a6>=256){e0.b=0
a6=l.$0()
if(a6==null?!1:a6)A.m(B.b)}if(!(i<b6.length))return A.a(b6,i)
a6=b6[i]
if(!(a6>=0&&a6<q.length))return A.a(q,a6)
q[a6].aS(0,b1)
for(h=i+1,g=h;g<b6.length;++g){a6=++e0.b
if(a6>=256){e0.b=0
a6=l.$0()
if(a6==null?!1:a6)A.m(B.b)}if(!d5.I(0,1))return d2
a6=b6.length
if(!(i<a6))return A.a(b6,i)
a8=b6[i]
if(!(g<a6))return A.a(b6,g)
if(!o.$2(a8,b6[g]))return d2}}if(!(b1<q.length))return A.a(q,b1)
a8=q[b1]
if(a8.a>0){a8.b=a8.c=a8.d=a8.e=a8.f=null
a8.a=0
a8.r=a8.r+1&1073741823}if(j)for(a8=f.b,b9=f.a,c0=a8.a,p=0;p<b6.length;b6.length===a6||(0,A.l)(b6),++p){c1=b6[p]
if(!(c1>=0&&c1<q.length))return A.a(q,c1)
c2=q[c1].a
if(!b9.I(0,1))A.m(B.r)
c3=++a8.b
if(c3>=256){a8.b=0
c3=c0.$0()
if(c3==null?!1:c3)A.m(B.b)}c3=f.e
c3===$&&A.X()
if(!(c1<c3.length))return A.a(c3,c1)
c4=c3[c1]
B.a.p(c3,c1,c2)
if(c2<c4){c2=f.d
c2===$&&A.X()
if(!(c1<c2.length))return A.a(c2,c1)
f.cj(c2[c1])}else if(c2>c4){c2=f.d
c2===$&&A.X()
if(!(c1<c2.length))return A.a(c2,c1)
f.av(c2[c1])}}}if(!d5.I(0,d3.a))return d2
c5=A.b([],m)
n=u.t
c6=A.b([0],n)
c7=A.b([],u.eR)
for(d=0;d<d4;++d){m=l.$0()
if(m==null?!1:m)A.m(B.b)
m=A.b([d],n)
if(!(d<a1.length))return A.a(a1,d)
j=a1[d]
a6=j.length
p=0
for(;p<j.length;j.length===a6||(0,A.l)(j),++p){c1=j[p]
if(!(c1>=0&&c1<d4))return A.a(a0,c1)
m.push(a0[c1])}B.a.aY(m)
c8=B.a.gai(c6)
c9=A.C(t,t)
for(d0=0;d0<m.length;++d0){j=++e0.b
if(j>=256){e0.b=0
j=l.$0()
if(j==null?!1:j)A.m(B.b)}if(!(d0<m.length))return A.a(m,d0)
c9.p(0,m[d0],c8+d0)}d1=A.bt(m,!1,t)
d1.$flags=3
B.a.n(c5,d1)
B.a.n(c6,c8+m.length)
B.a.n(c7,A.fA(c9,t,t))}return new A.co(A.x(a,t),A.x(a0,t),A.x(c5,u.L),A.x(c6,t),A.x(c7,u.bS),d3.a,d5.b,a4,d8,d6,d4,s,r)},
$ibl:1}
A.e5.prototype={
$1(a){var t=this.a,s=t.c
if(s==null)s=new Float64Array(this.b)
return new A.L(a,s,t.a,t.b)},
$S:20}
A.e6.prototype={
$2(a,b){var t,s
if(a!==b){t=this.c
if(!(a>=0&&a<t.length))return A.a(t,a)
t=t[a].X(0,b)}else t=!0
if(t)return!0
t=this.a
s=t.a
if(s>=262144)return!1
t.a=s+1
t=this.c
if(!(a>=0&&a<t.length))return A.a(t,a)
t[a].n(0,b)
if(!(b>=0&&b<t.length))return A.a(t,b)
t[b].n(0,a)
return!0},
$S:28}
A.eT.prototype={
I(a,b){var t=this.b
if(b>this.a-t)return!1
this.b=t+b
return!0}}
A.eS.prototype={
bS(a,b,c){var t,s,r,q,p,o,n,m=this,l=a.length
if(!m.a.I(0,l))throw A.d(B.r)
t=u.S
s=J.aL(l,t)
for(r=0;r<l;++r)s[r]=r
q=u.L
q.a(s)
m.c!==$&&A.cw()
m.c=s
s=J.aL(l,t)
for(r=0;r<l;++r)s[r]=r
q.a(s)
m.d!==$&&A.cw()
m.d=s
t=q.a(A.a1(l,0,!1,t))
m.e!==$&&A.cw()
m.e=t
for(q=m.b,p=q.a,r=0;r<l;++r){o=++q.b
if(o>=256){q.b=0
o=p.$0()
if(o==null?!1:o)A.m(B.b)}if(!(r<a.length))return A.a(a,r)
B.a.p(t,r,a[r].a)}for(n=(l/2|0)-1;n>=0;--n)m.av(n)},
ck(){if(!this.a.I(0,1))throw A.d(B.r)
this.b.bE()},
aD(a,b){var t,s,r
this.ck()
t=this.e
t===$&&A.X()
s=t.length
if(!(a<s))return A.a(t,a)
r=t[a]
if(!(b<s))return A.a(t,b)
t=t[b]
if(r>=t)t=r===t&&a<b
else t=!0
return t},
bk(a,b){var t,s,r=this.c
r===$&&A.X()
t=r.length
if(!(a>=0&&a<t))return A.a(r,a)
s=r[a]
if(!(b>=0&&b<t))return A.a(r,b)
t=r[b]
if(!(a>=0&&a<r.length))return A.a(r,a)
r[a]=t
if(!(b>=0&&b<r.length))return A.a(r,b)
r[b]=s
t=this.d
t===$&&A.X()
if(!(a<r.length))return A.a(r,a)
B.a.p(t,r[a],a)
B.a.p(t,s,b)},
av(a){var t,s,r,q,p,o=this
for(;;a=t){t=a*2+1
s=o.c
s===$&&A.X()
r=s.length
if(t>=r)return
q=t+1
if(q<r){if(!(q>=0))return A.a(s,q)
p=s[q]
if(!(t>=0))return A.a(s,t)
p=o.aD(p,s[t])
r=p}else r=!1
if(r)t=q
r=s.length
if(!(t>=0&&t<r))return A.a(s,t)
p=s[t]
if(!(a>=0&&a<r))return A.a(s,a)
if(!o.aD(p,s[a]))return
o.bk(a,t)}},
cj(a){var t,s,r,q
for(;a>0;a=t){t=B.f.a3(a-1,2)
s=this.c
s===$&&A.X()
r=s.length
if(!(a<r))return A.a(s,a)
q=s[a]
if(!(t>=0&&t<r))return A.a(s,t)
if(!this.aD(q,s[t]))return
this.bk(a,t)}}}
A.df.prototype={}
A.co.prototype={}
A.cn.prototype={}
A.bz.prototype={
cD(a,b){var t,s,r,q,p,o,n,m=this
if(m.a!==a.a||m.b!==a.b||m.c.length!==a.c.length||m.d.length!==a.d.length)return!1
for(t=m.c,s=t.length,r=a.c,q=r.length,p=b.a,o=0;o<s;++o){n=++b.b
if(n>=256){b.b=0
n=p.$0()
if(n==null?!1:n)A.m(B.b)}n=t[o]
if(!(o<q))return A.a(r,o)
if(n!==r[o])return!1}for(t=m.d,s=t.length,r=a.d,q=r.length,o=0;o<s;++o){n=++b.b
if(n>=256){b.b=0
n=p.$0()
if(n==null?!1:n)A.m(B.b)}n=t[o]
if(!(o<q))return A.a(r,o)
if(n!==r[o])return!1}return!0}}
A.de.prototype={
af(){var t=this.a.$0()
if(t==null?!1:t)throw A.d(B.b)},
bE(){var t=++this.b
if(t>=256){this.b=0
this.af()}}}
A.dc.prototype={}
A.dd.prototype={}
A.b5.prototype={
gbx(a){return isFinite(this.a)&&isFinite(this.b)&&isFinite(this.c)},
gu(a){return A.V(A.b([this.a,this.b,this.c],u.n))},
aQ(){var t,s,r,q,p=this,o=p.a,n=p.b,m=p.c,l=Math.max(Math.abs(o),Math.max(Math.abs(n),Math.abs(m)))
if(!p.gbx(0)||l===0)throw A.d(A.u("A direction must be finite and nonzero.",null))
t=o/l
s=n/l
r=m/l
q=Math.sqrt(t*t+s*s+r*r)
return new A.b5(t/q,s/q,r/q)},
m(a){return"Vec3("+A.n(this.a)+", "+A.n(this.b)+", "+A.n(this.c)+")"}}
A.bQ.prototype={}
A.dN.prototype={}
A.bN.prototype={}
A.bP.prototype={}
A.dx.prototype={
cK(a,b,c){var t=null
if(!b.gbx(0))throw A.d(A.u("A point must be finite.",t))
this.bd(A.aK(c,a,t,t,t,t,A.b([b.a,b.b,b.c],u.n)))
return new A.bQ(a)},
bu(a,b,c,d){var t=u.n,s=A.b([b],t),r=A.b([c],t)
this.bd(A.aK(!0,a,r,null,null,d==null?null:A.b([d],t),s))
return new A.dN(a)},
co(a,b,c){return this.bu(a,b,c,null)},
cp(a,b,c,d){return this.a2(a,A.b([b.a,c.a,d.a],u.s),1,new A.dA(),1e-7)},
cs(a,b,c){return this.a2(a,A.b([b.a.a,b.b.a,c.a.a,c.b.a],u.s),1,new A.dB(),1e-7)},
aR(a,b,c){return this.a2(a,A.b([b.a,c.a.a],u.s),1,new A.dE(c),1e-7)},
cH(a,b,c){return this.a2(a,A.b([b.a.a,b.b.a,c.a.a,c.b.a],u.s),3,new A.dC(),1e-9/Math.sqrt(3))},
cI(a,b,c){return this.a2(a,A.b([b.a.a,b.b.a,c.a.a,c.b.a],u.s),1,new A.dD(),1e-9)},
cl(a,b,c,d){var t=A.b([b.a.a,b.b.a,c.a.a,c.b.a,d.a],u.s)
this.a2(a,t,1,new A.dz(null),1e-9)},
ae(a){var t,s,r,q,p,o=this.d,n=a.a
if(o.N(n))throw A.d(A.u("Duplicate geometric constraint "+n+".",null))
for(t=a.b,s=t.length,r=this.c,q=0;q<s;++q){p=t[q]
if(!r.N(p))throw A.d(A.u("Unknown parameter "+p+".",null))}o.p(0,n,a)},
bd(a){var t=this.c,s=a.a
if(t.N(s))throw A.d(A.u("Duplicate geometric parameter "+s+".",null))
t.p(0,s,a)},
a2(a,b,c,d,e){var t,s,r,q
u.k.a(b)
u.A.a(d)
t=A.b1(b,A.D(b).c)
s=A.M(t,A.k(t).c)
t=A.b([],u.t)
for(r=b.length,q=0;q<b.length;b.length===r||(0,A.l)(b),++q)t.push(B.a.ag(s,b[q]))
this.ae(A.hi(new A.dy(d,t),a,s,c,e))}}
A.dA.prototype={
$1(a){var t,s
u.V.a(a)
if(2>=a.length)return A.a(a,2)
t=a[2]
if(0>=t.length)return A.a(t,0)
if(t[0].a<0)throw A.d(A.aD("Distance is negative."))
t=A.aw(A.aH(a[0],a[1]))
if(2>=a.length)return A.a(a,2)
s=a[2]
if(0>=s.length)return A.a(s,0)
return A.b([t.q(0,s[0])],u.W)},
$S:0}
A.dB.prototype={
$1(a){var t
u.V.a(a)
if(1>=a.length)return A.a(a,1)
t=A.aw(A.aH(a[1],a[0]))
if(3>=a.length)return A.a(a,3)
return A.b([t.q(0,A.aw(A.aH(a[3],a[2])))],u.W)},
$S:0}
A.dE.prototype={
$1(a){var t,s
u.V.a(a)
t=a.length
if(0>=t)return A.a(a,0)
s=a[0]
if(1>=t)return A.a(a,1)
return A.b([A.jz(A.aH(s,a[1]),this.a.b)],u.W)},
$S:0}
A.dC.prototype={
$1(a){var t
u.V.a(a)
if(1>=a.length)return A.a(a,1)
t=A.a5(A.aH(a[1],a[0]))
if(3>=a.length)return A.a(a,3)
return A.hQ(t,A.a5(A.aH(a[3],a[2])))},
$S:0}
A.dD.prototype={
$1(a){var t
u.V.a(a)
if(1>=a.length)return A.a(a,1)
t=A.a5(A.aH(a[1],a[0]))
if(3>=a.length)return A.a(a,3)
return A.b([A.hR(t,A.a5(A.aH(a[3],a[2])))],u.W)},
$S:0}
A.dz.prototype={
$1(a){var t,s,r,q,p,o
u.V.a(a)
if(1>=a.length)return A.a(a,1)
t=A.a5(A.aH(a[1],a[0]))
if(3>=a.length)return A.a(a,3)
s=A.a5(A.aH(a[3],a[2]))
r=A.aw(A.hQ(t,s))
q=r.br(A.hR(t,s))
if(4>=a.length)return A.a(a,4)
p=a[4]
if(0>=p.length)return A.a(p,0)
o=q.q(0,p[0])
if(o.a>3.141592653589793)o=o.q(0,6.283185307179586)
p=A.b([o.a<-3.141592653589793?o.j(0,6.283185307179586):o],u.W)
return p},
$S:0}
A.dy.prototype={
$1(a){var t,s,r,q,p
u.V.a(a)
t=A.b([],u.h)
for(s=this.b,r=s.length,q=0;q<s.length;s.length===r||(0,A.l)(s),++q){p=s[q]
if(!(p>=0&&p<a.length))return A.a(a,p)
t.push(a[p])}return this.a.$1(t)},
$S:0}
A.cL.prototype={
ah(a){return a.length===this.a&&B.d.aa(a,new A.dF())}}
A.dF.prototype={
$1(a){return isFinite(a)},
$S:1}
A.cI.prototype={
bB(a,b,c){var t,s,r,q,p,o,n
for(t=this.a,s=a.length,r=b.length,q=c.$flags|0,p=0;p<t;++p){if(!(p<s))return A.a(a,p)
o=a[p]
if(!(p<r))return A.a(b,p)
n=b[p]
q&2&&A.q(c)
if(!(p<c.length))return A.a(c,p)
c[p]=o+n}},
cJ(a,b){var t,s,r,q,p=b.length
B.d.a0(b,0,p,0)
for(t=this.a,s=b.$flags|0,r=0;r<t;++r){q=r*t+r
s&2&&A.q(b)
if(!(q<p))return A.a(b,q)
b[q]=1}}}
A.ay.prototype={
bN(a,b,c,d,e,f,g){var t,s,r,q,p,o,n,m=this,l=m.a,k=!0
if(l.length!==0)if(!J.h5(g)){t=m.r.a
s=g.length
if(t===s)if(t>0)if(m.d.length===s)if(m.e.length===s){k=m.f
k=k.length!==t||B.a.W(k,new A.dG())}}if(k)throw A.d(A.u("Invalid parameter block "+l+".",null))
for(k=g.length,t=m.d,s=t.length,r=m.e,q=r.length,p=0;p<k;++p){if(!(p<s))return A.a(t,p)
o=t[p]
if(!isNaN(o)){if(!(p<q))return A.a(r,p)
n=r[p]
o=isNaN(n)||o>n}else o=!0
if(o)throw A.d(A.u("Invalid bounds for "+l+".",null))}m.bp(g)},
bp(a){var t,s,r,q,p,o,n,m=this
u.H.a(a)
if(a.length!==m.b.length||!m.r.ah(new Float64Array(A.R(a))))throw A.d(A.u("Invalid coordinates for "+m.a+".",null))
for(t=a.length,s=m.d,r=s.length,q=m.e,p=q.length,o=0;o<t;++o){n=a[o]
if(!(o<r))return A.a(s,o)
if(!(n<s[o])){if(!(o<p))return A.a(q,o)
n=n>q[o]}else n=!0
if(n)throw A.d(A.u("Coordinates for "+m.a+" lie outside their bounds.",null))}}}
A.dG.prototype={
$1(a){A.am(a)
return!isFinite(a)||a<=0},
$S:1}
A.a8.prototype={
b2(a,b,c,d,e,f,g,h){var t,s,r=this,q=r.a,p=!0
if(q.length!==0){t=r.c
if(t>0){s=r.b
if(A.b1(s,A.D(s).c).a===c.length){s=r.e
if(s.length===t){p=r.f
p=p.length!==t||B.a.W(s,new A.dL())||B.a.W(p,new A.dM())}}}}if(p)throw A.d(A.u("Invalid residual block "+q+".",null))},
ct(a,b,c){return this.d.$3(a,b,c)}}
A.dL.prototype={
$1(a){A.am(a)
return!isFinite(a)||a<=0},
$S:1}
A.dM.prototype={
$1(a){A.am(a)
return!isFinite(a)||a<=0},
$S:1}
A.b7.prototype={}
A.ea.prototype={
$3(a,b,c){A.hT(this.a,this.b,this.c,u.E.a(a),b,u.C.a(c),null,null)},
$S:13}
A.f1.prototype={
$2(a,b){return A.t(a)+u.q.a(b).length},
$S:16}
A.cM.prototype={}
A.dm.prototype={
bM(b2){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1,a2,a3,a4,a5,a6,a7,a8,a9,b0,b1=this
for(t=b1.a,s=t.length,r=b1.c,q=0;q<s;++q){if(r.N(t[q].a))throw A.d(A.u("Duplicate parameter "+t[q].a+".",null))
r.p(0,t[q].a,q)}p=u.S
o=J.aL(s,p)
for(q=0;q<s;++q)o[q]=q
n=new A.du(o)
m=A.b([],u.x)
for(l=b1.b,k=l.length,j=u.fT,i=u.dD,h=i.h("h.E"),g=b1.d,f=u.t,e=0;e<k;++e){d=l[e]
c=d.a
if(g.N(c))throw A.d(A.u("Duplicate constraint "+c+".",null))
g.p(0,c,e)
b=A.b([],f)
for(c=d.b,a=c.length,a0=0;a0<a;++a0){a1=c[a0]
a2=r.i(0,a1)
if(a2==null)throw A.d(A.u("Unknown parameter "+a1+".",null))
B.a.n(b,a2)}B.a.n(m,b)
a3=A.M(new A.al(b,j.a(new A.dn(b1)),i),h)
for(q=1;q<a3.length;++q){c=n.$1(a3[q])
if(0>=a3.length)return A.a(a3,0)
B.a.p(o,c,n.$1(a3[0]))}}r=u.L
a4=A.C(p,r)
for(q=0;q<s;++q)if(!t[q].c)J.af(a4.ak(n.$1(q),new A.dp()),q)
a5=A.C(p,r)
for(e=0;e<k;++e){if(!(e<m.length))return A.a(m,e)
t=m[e]
s=A.D(t)
a3=new A.al(t,s.h("r(1)").a(new A.dq(b1)),s.h("al<1>"))
if(!a3.gv(0).l())a6=-1
else{a7=a3.gv(0)
if(!a7.l())A.m(A.bU())
a6=n.$1(a7.gt())}J.af(a5.ak(a6,new A.dr()),e)}t=A.hr(p)
t.B(0,new A.a0(a4,a4.$ti.h("a0<1>")))
t.B(0,new A.a0(a5,a5.$ti.h("a0<1>")))
for(t=A.j5(t,t.r,A.k(t).c),s=b1.e,r=b1.f,l=u.eq,k=b1.r,j=t.$ti.c;t.l();){i=t.d
if(i==null)i=j.a(i)
h=k.length
g=a4.i(0,i)
if(g==null)g=B.x
i=a5.i(0,i)
if(i==null)i=B.x
f=A.b([],l)
a8=new A.b8(h,g,A.C(p,p),f)
a8.bR(h,b1,g,i,m)
B.a.n(k,a8)
for(i=g.length,a0=0;a0<g.length;g.length===i||(0,A.l)(g),++a0)s.ak(g[a0],new A.ds()).n(0,h)
for(i=f.length,a0=0;a0<f.length;f.length===i||(0,A.l)(f),++a0){a9=f[a0]
r.p(0,a9.a,h)
for(g=a9.b,c=g.length,b0=0;b0<g.length;g.length===c||(0,A.l)(g),++b0)s.ak(g[b0],new A.dt()).n(0,h)}}},
gcB(){return B.a.ab(this.r,0,new A.dv(),u.S)}}
A.du.prototype={
$1(a){var t,s,r=this.a
for(;;){t=r.length
if(!(a>=0&&a<t))return A.a(r,a)
s=r[a]
if(!(s!==a))break
if(!(s>=0&&s<t))return A.a(r,s)
t=r[s]
if(!(a>=0&&a<r.length))return A.a(r,a)
r[a]=t
if(!(a<r.length))return A.a(r,a)
a=r[a]}return a},
$S:9}
A.dn.prototype={
$1(a){var t
A.t(a)
t=this.a.a
if(!(a>=0&&a<t.length))return A.a(t,a)
return!t[a].c},
$S:2}
A.dp.prototype={
$0(){return A.b([],u.t)},
$S:10}
A.dq.prototype={
$1(a){var t
A.t(a)
t=this.a.a
if(!(a>=0&&a<t.length))return A.a(t,a)
return!t[a].c},
$S:2}
A.dr.prototype={
$0(){return A.b([],u.t)},
$S:10}
A.ds.prototype={
$0(){return A.bs(u.S)},
$S:11}
A.dt.prototype={
$0(){return A.bs(u.S)},
$S:11}
A.dv.prototype={
$2(a,b){var t
A.t(a)
t=u.J.a(b).w
t===$&&A.X()
return a+t.length},
$S:21}
A.az.prototype={
aw(){return"GeometrySolveStatus."+this.b}}
A.bR.prototype={}
A.bO.prototype={
bO(a,b,c,d){var t,s=!0
if(this.a.length!==0){t=J.cv(c)
if(!t.gH(c))if(!t.W(c,new A.dH())){t=this.c
if(isFinite(t))if(t>0){s=this.d
s=s.length!==c.length||B.a.W(s,new A.dI())}}}if(s)throw A.d(A.u("Invalid geometric preference target.",null))}}
A.dH.prototype={
$1(a){return!isFinite(A.am(a))},
$S:1}
A.dI.prototype={
$1(a){A.am(a)
return!isFinite(a)||a<=0},
$S:1}
A.cN.prototype={}
A.ap.prototype={
aw(){return"GeometryPreferenceStatus."+this.b}}
A.dJ.prototype={}
A.aZ.prototype={}
A.bS.prototype={
gcC(){var t,s,r,q,p,o,n
for(t=this.e,s=t.length,r=0,q=0;q<s;++q){p=t[q]
o=p.f
n=o==null?null:p.d-o
if(n==null)return null
r+=n}return this.a===B.m?r:null}}
A.cO.prototype={
bP(a,b){var t,s,r,q,p,o,n,m,l,k,j=this,i=A.b([],u.w)
for(t=j.a,s=t.a,r=s.length,q=0;q<r;++q)i.push(new Float64Array(A.R(s[q].b)))
j.b=u.E.a(i)
i=t.r
p=i.length
o=J.aL(p,u.S)
for(n=0;n<p;++n)o[n]=n
j.e.B(0,o)
s=A.b([],u.d3)
for(r=i.length,q=0;q<i.length;i.length===r||(0,A.l)(i),++q){m=i[q]
l=m.f
k=new Float64Array(l)
s.push(new A.cu(m,t,k,new Float64Array(l)))}u.aL.a(s)
j.d!==$&&A.cw()
j.d=s},
aU(a,b){var t,s,r,q=this
u.H.a(b)
t=q.a
s=t.c.i(0,a)
if(s==null)throw A.d(A.u("Unknown parameter "+a+".",null))
r=t.a
if(s>>>0!==s||s>=r.length)return A.a(r,s)
r[s].bp(b)
r=q.b
r===$&&A.X()
if(s>>>0!==s||s>=r.length)return A.a(r,s)
if(A.i0(r[s],b))return
r=q.b
if(s>>>0!==s||s>=r.length)return A.a(r,s)
B.d.L(r[s],0,b)
t=t.e.i(0,s)
if(t==null)t=B.G
q.e.B(0,t);++q.w},
aX(a,b,c){var t,s,r,q=this.bX(a,B.I,null,c,null,u.r.a(b),B.U)
try{for(t=q.b_(),s=t.$ti,t=new A.bg(t.a(),s.h("bg<1>")),s=s.c;t.l();){r=t.b
if(r==null)s.a(r)}t=q.at
t.toString
return t}finally{this.x=!1}},
bI(a){return this.aX(B.a1,a,null)},
bX(b0,b1,b2,b3,b4,b5,b6){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1,a2,a3,a4,a5,a6,a7,a8=this,a9=null
u.r.a(b5)
if(a8.x)throw A.d(A.aD("This session already has an active solve."))
t=b0.c
s=b0.d
r=b0.e
q=b0.f
p=b0.r
o=b0.w
n=b0.x
if(!isFinite(t)||t<=0||!isFinite(s)||s<=0||!isFinite(r)||r<0||!isFinite(q)||q<0||!isFinite(p)||p<=0)A.m(A.u("Invalid geometric solve options.",a9))
m=b6.b
l=b6.e
k=b6.f
j=b6.r
i=b6.w
if(m<1||!isFinite(l)||l<=0||!isFinite(k)||k<=0||!isFinite(j)||j<=0||isNaN(i)||i<=0)A.m(A.u("Invalid geometric preference options.",a9))
if(b3!=null&&b3.a<0)throw A.d(A.u("Negative time limit.",a9))
h=A.b([],u.e2)
for(g=b5.length,f=a8.a,e=f.c,d=f.a,c=d.length,b=0;b<b5.length;b5.length===g||(0,A.l)(b5),++b){a=b5[b]
a0=A.fC(a.d,a.a,a.b,a.c)
a1=a0.a
a2=e.i(0,a1)
if(a2!=null){if(a2>>>0!==a2||a2>=c)return A.a(d,a2)
a3=!d[a2].r.ah(new Float64Array(A.R(a0.b)))}else a3=!0
if(a3)throw A.d(A.u("Invalid preference for "+a1+".",a9))
B.a.n(h,new A.aS(a2,a0,new Float64Array(A.R(a0.b))))}for(g=h.length,e=a8.e,a1=f.e,b=0;b<h.length;h.length===g||(0,A.l)(h),++b){a3=h[b].a
if(!(a3<c))return A.a(d,a3)
if(!d[a3].c){a3=a1.i(0,a3)
e.B(0,a3==null?B.G:a3)}}a4=a8.r
if(a4!=null)g=!(a4.r===p&&a4.w===o&&a4.x===n)
else g=!1
if(g){a5=f.r.length
a6=J.aL(a5,u.S)
for(a7=0;a7<a5;++a7)a6[a7]=a7
e.B(0,a6)}a8.x=!0
g=a8.w
f=A.b([],u.gA)
d=u.S
c=a8.b
c===$&&A.X()
c=A.eZ(c)
e=A.b1(e,d)
a1=new A.e7()
$.h1()
a3=$.e1.$0()
a1.a=a3
a1.b=null
return new A.db(a8,new A.bR(b0.a,b0.b,t,s,r,q,p,o,n),b1,b2,b3,g,h,new A.cN(b6.a,m,b6.c,b6.d,l,k,j,i),c,e,a1,f,A.bs(d))},
sc_(a){this.c=u.C.a(a)}}
A.bf.prototype={}
A.b8.prototype={
bR(a5,a6,a7,a8,a9){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1,a2,a3,a4=this
for(t=a4.b,s=t.length,r=a4.c,q=a6.a,p=q.length,o=0;o<t.length;t.length===s||(0,A.l)(t),++o){n=t[o]
r.p(0,n,a4.e)
m=a4.e
if(!(n>=0&&n<p))return A.a(q,n)
a4.e=m+q[n].r.a}t=u.t
l=A.b([0],t)
k=A.b([],t)
for(s=a8.length,m=a6.b,j=m.length,i=a4.d,o=0;o<a8.length;a8.length===s||(0,A.l)(a8),++o){h=a8[o]
if(!(h>=0&&h<a9.length))return A.a(a9,h)
g=a9[h]
f=A.b([],t)
e=A.b([],t)
d=A.b([],t)
for(c=g.length,b=0,a=0;a<g.length;g.length===c||(0,A.l)(g),++a){n=g[a]
a0=r.i(0,n)
a1=a0==null
B.a.n(e,a1?-1:f.length)
B.a.n(d,a1?-1:b)
if(!a1){if(!(n<p))return A.a(q,n)
b+=q[n].r.a
for(a2=0;a2<q[n].r.a;++a2)B.a.n(f,a0+a2)}}B.a.n(i,new A.bf(h,g,a4.f,e,d,b))
if(!(h<j))return A.a(m,h)
a3=0
for(;a3<m[h].c;++a3){B.a.B(k,f)
B.a.n(l,k.length);++a4.f}}t=new Int32Array(A.R(l))
a4.r!==$&&A.cw()
a4.r=t
t=new Int32Array(A.R(k))
a4.w!==$&&A.cw()
a4.w=t}}
A.cu.prototype={
gJ(){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a=this,a0=a.e
if(a0===$){t=a.a
s=u.S
r=u.q
q=u.gm
p=A.b([],q)
q=A.b([],q)
o=A.b([],u.w)
n=t.f
m=new Float64Array(n)
l=new Float64Array(n)
k=t.e
j=new Float64Array(k)
i=new Float64Array(k)
h=new Float64Array(k)
g=new Float64Array(n)
f=t.r
f===$&&A.X()
e=t.w
e===$&&A.X()
d=new Float64Array(e.length)
c=new A.e4(n,k,f,e,d)
c.bQ(e,k,f,n,d)
b=new A.eX(c,m,l,j,i,h,g,A.C(s,r),A.C(s,r),A.C(s,r),p,q,o)
b.bT(t,a.b)
a.e!==$&&A.kD()
a.e=b
a0=b}return a0}}
A.eX.prototype={
bT(a3,a4){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1,a2=this
for(t=a3.b,s=t.length,r=a2.y,q=a2.x,p=a4.a,o=p.length,n=a2.w,m=0;m<t.length;t.length===s||(0,A.l)(t),++m){l=t[m]
if(!(l>=0&&l<o))return A.a(p,l)
k=p[l].r.a
n.p(0,l,new Float64Array(k*k))
q.p(0,l,new Float64Array(k))
r.p(0,l,new Float64Array(k))}for(t=a3.d,s=t.length,r=a2.as,q=a4.b,n=q.length,k=a2.Q,j=u.w,i=a2.z,m=0;m<t.length;t.length===s||(0,A.l)(t),++m){h=t[m]
g=h.a
if(!(g>=0&&g<n))return A.a(q,g)
f=q[g]
e=A.b([],j)
for(d=h.b,c=d.length,b=0;b<d.length;d.length===c||(0,A.l)(d),++b){l=d[b]
if(!(l<o))return A.a(p,l)
a=p[l]
e.push(new Float64Array(a.r.a))}B.a.n(i,e)
e=A.b([],j)
for(c=d.length,a=f.c,a0=f instanceof A.b7,b=0;b<d.length;d.length===c||(0,A.l)(d),++b){l=d[b]
if(a0){if(!(l<o))return A.a(p,l)
a1=p[l].c}else a1=!1
if(a1)a1=0
else{if(!(l<o))return A.a(p,l)
a1=p[l].r.a*a}e.push(new Float64Array(a1))}B.a.n(k,e)
g=q[g]
B.a.n(r,new Float64Array(g.c))}}}
A.eJ.prototype={}
A.aS.prototype={}
A.eI.prototype={}
A.db.prototype={
F(){var t,s=this
if(s.a.w!==s.f)return s.ch=B.C
t=s.ch
if(t!=null)return t
t=s.e
if(t!=null&&A.fB(s.z.gbv(),0).a>=t.a)return s.ch=B.a3
return null},
ci(){return this.F()!=null},
b_(){return new A.au(this.bK(),u.p)},
bK(){var t=this
return function(){var s=0,r=2,q=[],p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a
return function $async$b_(a0,a1,a2){if(a1===1){q.push(a2)
s=r}for(;;)switch(s){case 0:a=t.F()
if(a!=null){t.Z(a)
s=1
break}p=t.a,o=p.a.r,n=o.length,m=t.Q,l=t.b.a,k=t.y,j=p.f,i=t.as,h=t.x,g=0
case 3:if(!(g<o.length)){s=5
break}f=o[g]
e=p.d
e===$&&A.X()
d=f.a
if(!(d<e.length)){A.a(e,d)
s=1
break}c=e[d]
a=t.F()
if(a!=null){t.Z(a)
s=1
break}if(!k.X(0,d)&&j.N(d)){e=j.i(0,d)
e.toString
B.a.n(m,e)
i.n(0,d);++t.k2
s=4
break}++t.k1
s=6
return a0.aJ(t.aH(c,l))
case 6:if(c.r)i.n(0,d)
if(t.ay!=null){B.a.n(m,t.au(c,!1))
p=t.ay
p.toString
t.M(p,t.CW)
s=1
break}b=f.e===0||t.a8(c,h,!0)
a=t.F()
if(a!=null){t.Z(a)
s=1
break}if(!(t.a_(c,!1)<=1)){t.M(B.h,"Residual callback changed during evaluation.")
s=1
break}B.a.n(m,t.au(c,b))
s=7
return a0.b=0,1
case 7:case 4:o.length===n||(0,A.l)(o),++g
s=3
break
case 5:s=t.r.length!==0?8:9
break
case 8:s=10
return a0.aJ(t.bc())
case 10:if(t.at!=null){s=1
break}case 9:a=t.F()
t.Z(a==null?B.m:a)
case 1:return 0
case 2:return a0.c=q.at(-1),3}}}},
bc(){return new A.au(this.c6(),u.p)},
c6(){var t=this
return function(){var s=0,r=2,q=[],p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1,a2,a3,a4,a5,a6,a7,a8,a9,b0,b1,b2,b3,b4,b5,b6,b7,b8,b9,c0,c1,c2,c3,c4,c5,c6,c7,c8,c9,d0,d1,d2,d3,d4,d5,d6,d7,d8,d9,e0,e1,e2,e3,e4,e5,e6,e7,e8,e9,f0,f1,f2,f3,f4,f5,f6,f7,f8,f9,g0
return function $async$bc(g1,g2,g3){if(g2===1){q.push(g3)
s=r}for(;;)A:switch(s){case 0:for(p=t.r,o=p.length,n=t.a,m=n.a,l=m.a,k=l.length,j=t.x,i=0;i<p.length;p.length===o||(0,A.l)(p),++i){h=p[i]
g=h.a
if(!(g<k)){A.a(l,g)
s=1
break A}f=l[g]
if(!(g<j.length)){A.a(j,g)
s=1
break A}A.jX(f.r,j[g],h.c)}o=B.a.gaL(t.aG())
t.cy=o
if(!isFinite(o)){t.M(B.h,"Preference objective is non-finite.")
s=1
break}o=m.r,m=o.length,g=t.Q,f=t.w,e=f.b,d=t.b,c=d.f,b=f.c,a=f.f,a0=f.w,a1=f.a,a2=f.e,a3=d.w,d=d.x,a4=f.d,f=f.r,a5=t.gaI(),a6=u.S,a7=u.q,a8=A.D(p),a9=a8.h("r(1)"),a8=a8.h("al<1>"),b0=a8.h("h.E"),i=0
case 3:if(!(i<o.length)){s=5
break}b1=o[i]
b2=A.M(new A.al(p,a9.a(new A.eN(b1)),a8),b0)
if(b2.length===0){s=4
break}b3=n.d
b3===$&&A.X()
b4=b1.a
if(!(b4<b3.length)){A.a(b3,b4)
s=1
break}b5=b3[b4]
b4=A.C(a6,a7)
for(b3=b1.b,b6=b3.length,b7=0;b7<b3.length;b3.length===b6||(0,A.l)(b3),++b7){b8=b3[b7]
if(!(b8>=0&&b8<k)){A.a(l,b8)
s=1
break A}b9=l[b8]
b4.p(0,b8,new Float64Array(b9.r.a))}b6=b1.f
c0=new Float64Array(b6)
c1=new Float64Array(b6)
b6=b1.c,b9=b5.c,c2=b5.d,c3=!1,c4=0
case 6:if(!!c3){s=8
break}c5=t.F()
if(c5!=null){t.Z(c5)
s=1
break}if(!t.a8(b5,j,!0)){p=t.F()
if(p==null)p=B.h
t.M(p,t.ax)
s=1
break}c6=t.c9(b5,b2)
c7=c6.a
if(!isFinite(c7)||!isFinite(c6.c)||B.d.W(c6.d,new A.eO())){t.M(B.h,"Preference objective or derivative is non-finite.")
s=1
break}if(c6.b<=a){s=8
break}c8=b5.gJ()
c9=c6.d
d0=A.kw(c8.a,c9,a3,d,a4,f,a5)
c5=t.F()
if(c5!=null){t.Z(c5)
s=1
break}d1=d0.a
if(d1!==B.e){t.M(d1===B.k?B.u:B.h,"The preference nullspace projection did not converge.")
s=1
break}d1=d0.b
d2=A.V(d1)
if(d2<=a2*Math.max(1,A.V(c9))){s=8
break}if(c4>=a1){t.M(B.u,"Preference iteration budget reached; hard constraints remain feasible, but this transaction was not committed.")
s=1
break}++t.db
for(c9=b3.length,b7=0;b7<b3.length;b3.length===c9||(0,A.l)(b3),++b7){b8=b3[b7]
d3=b4.i(0,b8)
d3.toString
if(!(b8>=0&&b8<j.length)){A.a(j,b8)
s=1
break A}B.d.L(d3,0,j[b8])}B.d.L(c0,0,b9)
B.d.L(c1,0,c2)
d4=new A.eQ(t,b1,b4,b5,c0,c1)
d5=t.c8(b5,b2,d1)
if(!isFinite(d5)||d5<=0){t.M(B.h,"Preference directional curvature is undefined.")
s=1
break}d6=d2*d2/d5
if(d2*d6>a0)d6=a0/d2
c9=d1.length,d7=!1,d8=null,d9=0
case 9:if(!(e0=!1,d9<e)){s=11
break}d4.$0()
for(d3=b3.length,e1=-d6,e2=!0,e3=0,b7=0;b7<b3.length;b3.length===d3||(0,A.l)(b3),++b7){b8=b3[b7]
if(!(b8>=0&&b8<k)){A.a(l,b8)
s=1
break A}e4=l[b8]
e5=b6.i(0,b8)
e5.toString
e6=c8.x.i(0,b8)
for(e7=e6.length,e8=e4.f,e9=e8.length,f0=e6.$flags|0,f1=0;f1<e7;++f1){f2=e5+f1
if(!(f2<c9)){A.a(d1,f2)
s=1
break A}f2=d1[f2]
if(!(f1<e9)){A.a(e8,f1)
s=1
break A}f3=e8[f1]
f0&2&&A.q(e6)
e6[f1]=e1*f2*f3}e5=e4.r
e7=b4.i(0,b8)
e7.toString
if(!(b8<j.length)){A.a(j,b8)
s=1
break A}e5.bB(e7,e6,j[b8])
e7=e4.d
f0=e7.length
f2=e4.e
f3=f2.length
f1=0
for(;;){if(!(b8<j.length)){A.a(j,b8)
s=1
break A}f4=j[b8]
if(!(f1<f4.length))break
f5=f4[f1]
if(!(f1<f0)){A.a(e7,f1)
s=1
break A}f6=e7[f1]
if(!(f1<f3)){A.a(f2,f1)
s=1
break A}f6=B.n.aK(f5,f6,f2[f1])
f4.$flags&2&&A.q(f4)
f4[f1]=f6
if(!(b8<j.length)){A.a(j,b8)
s=1
break A}f6=j[b8]
if(!(f1<f6.length)){A.a(f6,f1)
s=1
break A}f6=f6[f1]
f4=b4.i(0,b8)
if(!(f1<f4.length)){A.a(f4,f1)
s=1
break A}f4=f4[f1]
if(!(f1<e9)){A.a(e8,f1)
s=1
break A}f7=(f6-f4)/e8[f1]
e3+=f7*f7;++f1}if(!(b8<j.length)){A.a(j,b8)
s=1
break A}e2=B.v.am(e2,e5.ah(j[b8]))}if(e2&&Math.sqrt(e3)<=c){d4.$0()
c3=!0
s=11
break}s=e2?12:14
break
case 12:++t.dy
s=15
return g1.aJ(t.aH(b5,b))
case 15:c5=t.F()
if(c5!=null){d4.$0()
t.Z(c5)
s=1
break}if(t.ay==null&&t.a_(b5,!1)<=1){f8=t.bf(b5,b2,!1)
d3=f8.a
e1=!1
if(isFinite(d3))if(d3<c7)d3=d3<=c7-0.0001*d6*d2*d2||f8.b<=a
else d3=e1
else d3=e1
if(d3){++t.dx
if(f8.b<=a)c3=!0
e0=!0
d7=!0
s=11
break}d7=!0}else d8=t.ay
s=13
break
case 14:d8=B.h
case 13:d6*=0.5
s=16
return g1.b=0,1
case 16:case 10:++d9
s=9
break
case 11:if(!e0&&!c3){d4.$0()
if(d7)p=B.o
else p=d8==null?B.o:d8
t.M(p,"No feasible improving preference step was found; the transaction was not committed.")
s=1
break}s=17
return g1.b=0,1
case 17:case 7:++c4
s=6
break
case 8:if(!t.a8(b5,j,!0)||!(t.a_(b5,!1)<=1)){p=t.F()
if(p==null)p=B.h
o=t.ax
t.M(p,o==null?"Required constraints failed final preference validation.":o)
s=1
break}f9=t.au(b5,!0)
g0=B.a.cv(g,new A.eP(b1))
if(g0>=0)B.a.p(g,g0,f9)
else B.a.n(g,f9)
case 4:o.length===m||(0,A.l)(o),++i
s=3
break
case 5:t.cx=t.ba(t.aG()[1]<=a?B.V:B.B)
case 1:return 0
case 2:return g1.c=q.at(-1),3}}}},
bf(b3,b4,b5){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1,a2,a3,a4,a5,a6,a7,a8,a9,b0,b1,b2
u.Q.a(b4)
t=b3.a
s=t.e
r=new Float64Array(s)
q=A.C(u.S,u.i)
for(p=b4.length,o=this.x,n=this.a.a.a,m=n.length,t=t.c,l=0,k=0,j=0;j<b4.length;b4.length===p||(0,A.l)(b4),++j){i=b4[j]
h=i.a
g=i.b
if(!(h<m))return A.a(n,h)
f=n[h]
e=f.r.a
d=t.i(0,h)
d.toString
b3.gJ().w.i(0,h).toString
for(c=f.f,b=c.length,a=g.c,a0=g.d,a1=a0.length,a2=o.length,a3=i.c,a4=a3.length,a5=0,a6=0,a7=0;a7<e;++a7){if(!(a7<a1))return A.a(a0,a7)
a8=a0[a7]
if(!(h<a2))return A.a(o,h)
a9=o[h]
if(!(a7<a9.length))return A.a(a9,a7)
a9=a9[a7]
if(!(a7<a4))return A.a(a3,a7)
b0=(a9-a3[a7])/a8
a5+=b0*b0
if(!b5)continue
if(!(a7<b))return A.a(c,a7)
b1=c[a7]/a8
a9=d+a7
if(!(a9<s))return A.a(r,a9)
b2=r[a9]
if(!(a9<s))return A.a(r,a9)
r[a9]=b2+a*b0*b1
a6=Math.max(a6,a*b1*b1)
b5=!0}l+=0.5*a*a5
k=Math.max(k,Math.sqrt(a5))
d=q.i(0,h)
if(d==null)d=0
q.p(0,h,d+a6)}return new A.eI(l,k,q.a===0?1:new A.ai(q,q.$ti.h("ai<2>")).cL(0,B.H),r)},
c9(a,b){return this.bf(a,b,!0)},
aG(){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b
for(t=this.r,s=t.length,r=this.x,q=0,p=0,o=0;o<t.length;t.length===s||(0,A.l)(t),++o){n=t[o]
for(m=n.c,l=m.length,k=n.a,j=r.length,i=n.b,h=i.d,g=h.length,f=0,e=0;e<l;++e){if(!(k<j))return A.a(r,k)
d=r[k]
if(!(e<d.length))return A.a(d,e)
d=d[e]
c=m[e]
if(!(e<g))return A.a(h,e)
b=(d-c)/h[e]
f+=b*b}q+=0.5*i.c*f
p=Math.max(p,Math.sqrt(f))}return A.b([q,p],u.n)},
c8(a5,a6,a7){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1,a2,a3,a4
u.Q.a(a6)
for(t=a6.length,s=a7.length,r=this.a.a.a,q=r.length,p=a5.a.c,o=0,n=0;n<a6.length;a6.length===t||(0,A.l)(a6),++n){m=a6[n]
l=m.a
if(!(l<q))return A.a(r,l)
k=r[l]
j=p.i(0,l)
j.toString
i=a5.gJ().w.i(0,l)
for(l=k.r.a,h=m.b,g=h.d,f=g.length,h=h.c,e=i.length,d=k.f,c=d.length,b=0;b<l;++b){for(a=b*l,a0=0,a1=0;a1<l;++a1){a2=a+a1
if(!(a2<e))return A.a(i,a2)
a2=i[a2]
if(!(a1<c))return A.a(d,a1)
a3=d[a1]
a4=j+a1
if(!(a4<s))return A.a(a7,a4)
a0+=a2*a3*a7[a4]}if(!(b<f))return A.a(g,b)
a0/=g[b]
o+=h*a0*a0}}return o},
ba(a){this.aG()
this.cy.toString
return new A.dJ()},
aH(a,b){return new A.au(this.cf(a,b),u.p)},
cf(a,b){var t=this
return function(){var s=a,r=b
var q=0,p=2,o=[],n,m,l,k,j,i,h,g,f,e,d,c,a0,a1,a2,a3,a4,a5,a6,a7,a8,a9,b0,b1,b2,b3,b4,b5,b6,b7,b8,b9,c0,c1,c2,c3,c4,c5,c6,c7,c8,c9,d0,d1,d2,d3,d4,d5,d6,d7,d8,d9,e0,e1
return function $async$aH(e2,e3,e4){if(e3===1){o.push(e4)
q=p}for(;;)A:switch(q){case 0:t.CW=t.ay=null
n=s.a
m=t.x
if(!t.a8(s,m,!1)){m=t.F()
t.ay=m==null?B.h:m
t.CW=t.ax
q=1
break}q=3
return e2.b=0,1
case 3:l=t.b
k=l.c
j=A.bt(m,!0,u.q)
for(i=n.b,h=i.length,g=0;g<i.length;i.length===h||(0,A.l)(i),++g){f=i[g]
e=s.gJ().y.i(0,f)
e.toString
B.a.p(j,f,e)}h=l.f
e=t.a.a.a
d=e.length
c=n.c
a0=t.c
a1=s.d
a2=l.b
a3=l.d
a4=t.gaI()
l=l.e
a5=s.c
a6=2
a7=B.u
a8=0
case 4:if(!(a8<r&&!(t.a_(s,!1)<=1))){q=5
break}a9=t.F()
if(a9!=null){t.ay=a9
q=1
break}if(n.e===0){a7=B.o
q=5
break}if(!t.a8(s,m,!0)){m=t.F()
t.ay=m==null?B.h:m
t.CW=t.ax
q=1
break}++t.id
b0=s.gJ()
b1=b0.a
b2=b0.e
b1.Y(a1,b2)
b3=b0.d
b1.bA(b3)
for(b4=0,b5=1e-12,b6=0;b7=n.e,b6<b7;++b6){if(!(b6<b2.length)){A.a(b2,b6)
q=1
break A}b4=Math.max(b4,Math.abs(b2[b6]))
if(!(b6<b3.length)){A.a(b3,b6)
q=1
break A}b5=Math.max(b5,b3[b6])}B.d.a0(b3,0,b7,b5)
b8=0.5*A.bE(a1,a1)
if(!isFinite(b8)||!isFinite(b4)||B.d.W(b3,new A.eR())){a7=B.h
q=5
break}if(b4<=l){a7=B.o
q=5
break}++t.fy
b9=a0.a4(b1,a1,k,b3,a2,a3,a4)
t.go=t.go+b9.c
a9=t.F()
if(a9!=null){t.ay=a9
q=1
break}b3=b9.a
q=b3!==B.e?7:8
break
case 7:if(b3===B.l){t.ay=B.a2
q=1
break}k*=a6
a6*=2
a7=b3===B.k?B.u:B.h
if(!isFinite(k)||k>1e30){q=5
break}q=9
return e2.b=0,1
case 9:q=6
break
case 8:b3=b0.f
b7=b9.b
B.d.L(b3,0,b7)
for(c0=i.length,c1=b7.length,c2=!0,g=0;g<i.length;i.length===c0||(0,A.l)(i),++g){f=i[g]
if(!(f>=0&&f<d)){A.a(e,f)
q=1
break A}c3=e[f]
c4=c.i(0,f)
c4.toString
c5=b0.x.i(0,f)
for(c6=c5.length,c7=c3.f,c8=c7.length,c9=c5.$flags|0,d0=0;d0<c6;++d0){d1=c4+d0
if(!(d1<c1)){A.a(b7,d1)
q=1
break A}d1=b7[d1]
if(!(d0<c8)){A.a(c7,d0)
q=1
break A}d2=c7[d0]
c9&2&&A.q(c5)
c5[d0]=d1*d2}c6=c3.r
if(!(f<m.length)){A.a(m,f)
q=1
break A}c9=m[f]
if(!(f<j.length)){A.a(j,f)
q=1
break A}c6.bB(c9,c5,j[f])
c9=c3.d
d1=c9.length
d2=c3.e
d3=d2.length
d0=0
for(;;){if(!(f<j.length)){A.a(j,f)
q=1
break A}d4=j[f]
if(!(d0<d4.length))break
d5=d4[d0]
if(!(d0<d1)){A.a(c9,d0)
q=1
break A}d6=c9[d0]
if(!(d0<d3)){A.a(d2,d0)
q=1
break A}d6=B.n.aK(d5,d6,d2[d0])
d4.$flags&2&&A.q(d4)
d4[d0]=d6
d6=c4+d0
if(!(f<j.length)){A.a(j,f)
q=1
break A}d4=j[f]
if(!(d0<d4.length)){A.a(d4,d0)
q=1
break A}d4=d4[d0]
if(!(f<m.length)){A.a(m,f)
q=1
break A}d5=m[f]
if(!(d0<d5.length)){A.a(d5,d0)
q=1
break A}d5=d5[d0]
if(!(d0<c8)){A.a(c7,d0)
q=1
break A}d7=c7[d0]
b3.$flags&2&&A.q(b3)
if(!(d6<b3.length)){A.a(b3,d6)
q=1
break A}b3[d6]=(d4-d5)/d7;++d0}if(!(f<j.length)){A.a(j,f)
q=1
break A}c2=B.v.am(c2,c6.ah(j[f]))}if(A.V(b3)<=h){a7=B.o
q=5
break}d8=!1
if(c2&&t.b7(s,j,!1,!0)){b7=b0.c
d9=0.5*A.bE(b7,b7)
c0=b0.r
b1.a1(b3,c0)
e0=-A.bE(b2,b3)-0.5*A.bE(c0,c0)
e1=e0>0?(b8-d9)/e0:-1
if(isFinite(d9))if(!(t.a_(s,!0)<=1)){b1=d9<b8&&e1>0.0001
d8=b1}else d8=!0
if(d8){for(b1=i.length,g=0;g<i.length;i.length===b1||(0,A.l)(i),++g){f=i[g]
if(!(f>=0&&f<m.length)){A.a(m,f)
q=1
break A}b2=m[f]
if(!(f<j.length)){A.a(j,f)
q=1
break A}B.d.L(b2,0,j[f])}B.d.L(a5,0,b0.b)
B.d.L(a1,0,b7)
k=B.n.aK(k*Math.max(0.3333333333333333,1-Math.pow(2*e1-1,3)),1e-15,1e30)
a6=2}}a9=t.F()
if(a9!=null){t.ay=a9
q=1
break}if(!d8){k*=a6
a6*=2}if(!isFinite(k)||k>1e30){a7=B.o
q=5
break}q=10
return e2.b=0,1
case 10:case 6:++a8
q=4
break
case 5:if(!(t.a_(s,!1)<=1)){t.ay=a7
t.CW="Required equations remain outside tolerance; local nonconvergence does not prove infeasibility."}case 1:return 0
case 2:return e2.c=o.at(-1),3}}}},
b7(b7,b8,b9,c0){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1,a2,a3,a4,a5,a6,a7,a8,a9,b0,b1,b2,b3,b4,b5,b6=this
u.E.a(b8)
t=c0?b7.gJ().b:b7.c
s=c0?b7.gJ().c:b7.d
b6.ax=null
try{if(b9)for(a3=b7.a.b,a4=a3.length,a5=b6.a.a.a,a6=0;a6<a3.length;a3.length===a4||(0,A.l)(a3),++a6){r=a3[a6]
a7=B.a.i(a5,r)
a8=B.a.i(b8,r)
a9=b7.gJ().w.i(0,r)
a9.toString
a7.r.cJ(a8,a9)}q=0
a3=b7.a.d
a4=b6.a.a
a5=a4.a
a7=!b9
a4=a4.b
a8=a4.length
for(;;){a9=q
b0=a3.length
if(typeof a9!=="number")return a9.A()
if(!(a9<b0))break
if(b6.F()!=null)return!1
p=B.a.i(a3,q)
a9=p.a
if(!(a9>=0&&a9<a8))return A.a(a4,a9)
o=a4[a9]
a9=b7.gJ()
n=B.a.i(a9.z,q)
m=B.a.i(a9.Q,q)
l=0
for(;;){b0=l
b1=J.y(n)
if(typeof b0!=="number")return b0.A()
if(!(b0<b1))break
b0=l
b1=B.a.i(p.b,l)
if(!(b1<b8.length))return A.a(b8,b1)
J.a7(n,b0,b8[b1])
if(b9)B.d.a0(J.c(m,l),0,J.c(m,l).length,0)
b0=l
if(typeof b0!=="number")return b0.j()
l=b0+1}k=B.a.i(a9.as,q)
J.iv(k,0,J.y(k),0/0)
if(o instanceof A.b7){b0=o.a
b1=o.c
b2=o.r
b3=b9?m:null
b4=p.e
A.hT(b0,b1,b2,n,k,b3,p.f,b4)
if(b9)b6.k3=b6.k3+p.f}else{b0=b9?m:null
o.ct(n,k,b0)}++b6.fr
if(b9)++b6.fx
j=0
for(;;){b0=j
b1=o.c
if(typeof b0!=="number")return b0.A()
if(!(b0<b1))break
A:{b0=p.c
b1=j
if(typeof b1!=="number")return A.z(b1)
i=b0+b1
J.a7(t,i,J.c(k,j))
J.a7(s,i,J.c(k,j)/B.a.i(o.f,j))
if(!isFinite(J.c(s,i))){b6.ax="Non-finite residual in "+o.a+"."
return!1}if(a7)break A
h=0
for(;;){b0=h
b1=J.y(n)
if(typeof b0!=="number")return b0.A()
if(!(b0<b1))break
B:{g=B.a.i(p.b,h)
f=B.a.i(a5,g)
if(f.c)break B
b0=a9.w.i(0,g)
b0.toString
e=b0
d=f.r.a
c=f.r.a
b=0
for(;;){b0=b
b1=c
if(typeof b0!=="number")return b0.A()
if(typeof b1!=="number")return A.z(b1)
if(!(b0<b1))break
a=0
a0=0
for(;;){b0=a0
b1=d
if(typeof b0!=="number")return b0.A()
if(typeof b1!=="number")return A.z(b1)
if(!(b0<b1))break
b0=a
b1=J.c(m,h)
b2=j
b3=d
if(typeof b2!=="number")return b2.k()
if(typeof b3!=="number")return A.z(b3)
b4=a0
if(typeof b4!=="number")return A.z(b4)
b4=b2*b3+b4
if(b4>>>0!==b4||b4>=b1.length)return A.a(b1,b4)
b4=b1[b4]
b1=a0
b3=c
if(typeof b1!=="number")return b1.k()
if(typeof b3!=="number")return A.z(b3)
b2=b
if(typeof b2!=="number")return A.z(b2)
b2=J.c(e,b1*b3+b2)
if(typeof b0!=="number")return b0.j()
a=b0+b4*b2
b0=a0
if(typeof b0!=="number")return b0.j()
a0=b0+1}b0=a
b1=B.a.i(f.f,b)
if(typeof b0!=="number")return b0.k()
a1=b0*b1/B.a.i(o.f,j)
if(!isFinite(a1)){b6.ax="Non-finite Jacobian in "+o.a+"."
return!1}b0=a9.a
b1=B.D.i(b0.c,i)
b2=B.a.i(p.d,h)
b3=b
if(typeof b3!=="number")return A.z(b3)
B.d.p(b0.e,b1+b2+b3,a1)
b0=b
if(typeof b0!=="number")return b0.j()
b=b0+1}}b0=h
if(typeof b0!=="number")return b0.j()
h=b0+1}}b0=j
if(typeof b0!=="number")return b0.j()
j=b0+1}a9=q
if(typeof a9!=="number")return a9.j()
q=a9+1}if(!c0)b7.r=!0
return!0}catch(b5){a2=A.cx(b5)
b6.ax="Residual evaluation failed: "+A.n(a2)
return!1}},
a8(a,b,c){return this.b7(a,b,c,!1)},
a_(a,b){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d=b?a.gJ().b:a.c
for(t=a.a.d,s=t.length,r=d.length,q=this.a.a.b,p=q.length,o=0,n=0;n<s;++n){m=t[n]
l=m.a
if(!(l>=0&&l<p))return A.a(q,l)
k=q[l]
for(l=k.c,j=m.c,i=k.e,h=i.length,g=0;g<l;++g){f=j+g
if(!(f<r))return A.a(d,f)
f=d[f]
if(!(g<h))return A.a(i,g)
e=Math.abs(f)/i[g]
if(!isFinite(e))return 1/0
o=Math.max(o,e)}}return o},
c5(a){return this.a_(a,!1)},
au(a9,b0){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1,a2=this,a3=a9.a,a4=A.b([],u.s),a5=a3.e,a6=a2.b,a7=a6.w,a8=a5<=a7&&a3.f*a5<=a6.x
if(!a8)a9.f=null
if(a5===0||a3.f===0)t=0
else if(b0&&a8){s=a9.f
if(s!=null){a5=a9.gJ()
a5=s.b===a6.r&&s.c===a7&&s.d===a6.x&&A.i0(s.a,a5.a.e)}else a5=!1
if(a5){t=s.e
B.a.B(a4,s.f);++a2.ok}else{a5=a9.gJ().a
r=a5.cN();++a2.k4
q=a6.r
p=a2.gaI()
o=A.i5(r,a3.f,a3.e,q,p)
t=o==null?null:o.a
n=t!=null
if(n&&a3.f>t){m=r.length
l=new Float64Array(m)
for(k=a3.f,j=a3.e,i=0;i<k;++i)for(h=i*j,g=0;g<j;++g){f=g*k+i
e=h+g
if(!(e<m))return A.a(r,e)
e=r[e]
if(!(f<m))return A.a(l,f)
l[f]=e}++a2.k4
d=A.i5(l,a3.e,a3.f,q,p)
n=d!=null&&d.a===t
if(n){p=d.b
c=A.b1(p,A.D(p).c)
for(p=a3.d,m=p.length,k=a2.a.a.b,j=k.length,b=0;b<p.length;p.length===m||(0,A.l)(p),++b){a=p[b]
h=a.a
if(!(h>=0&&h<j))return A.a(k,h)
a0=k[h]
for(h=a0.c,f=a.c,a1=!0,i=0;i<h;++i)a1=B.v.am(a1,!c.X(0,f+i))
if(a1)B.a.n(a4,a0.a)}}}if(n){t.toString
a9.f=new A.eJ(new Float64Array(A.R(a5.e)),q,a7,a6.x,t,A.x(a4,u.N))}}}else t=null
a5=u.N
A.x(J.iA(a3.b,new A.eL(a2),u.z),a5)
a6=a3.d
a7=A.D(a6)
A.x(new A.a2(a6,a7.h("@(1)").a(new A.eM(a2)),a7.h("a2<1,@>")),a5)
a7=a3.e
A.x(a4,a5)
a2.c5(a9)
return new A.aZ(a3.a,a7,t)},
M(a7,a8){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1,a2,a3,a4=this,a5=a4.a,a6=a4.f
if(a5.w!==a6)a7=B.C
t=a4.z
if(t.b==null)t.b=$.e1.$0()
if(a4.cy!=null)s=a4.cx==null||a7!==B.m
else s=!1
if(s){switch(a7.a){case 0:s=B.B
break
case 1:s=B.X
break
case 2:s=B.Y
break
case 3:s=B.Z
break
case 4:s=B.W
break
case 5:s=B.a_
break
case 6:s=B.a0
break
default:s=null}a4.cx=a4.ba(s)}s=u.N
r=u.H
q=A.C(s,r)
for(p=a5.a,o=p.r,n=o.length,m=p.b,l=m.length,k=u.i,j=a4.as,i=0;i<o.length;o.length===n||(0,A.l)(o),++i){h=o[i]
g=h.a
if(!j.X(0,g))continue
f=a5.d
f===$&&A.X()
if(!(g<f.length))return A.a(f,g)
e=f[g]
for(g=h.d,f=g.length,d=e.c,c=d.length,b=0;b<g.length;g.length===f||(0,A.l)(g),++b){a=g[b]
a0=a.a
if(!(a0>=0&&a0<l))return A.a(m,a0)
a1=m[a0]
a0=a.c
a2=A.bt(new Float64Array(d.subarray(a0,A.jw(a0,a0+a1.c,c))),!1,k)
a2.$flags=3
q.p(0,a1.a,a2)}}o=a4.x
n=A.k1(p,o)
r=A.fA(q,s,r)
s=a4.Q
m=A.x(s,u.M)
p.gcB()
A.fB(t.gbv(),0)
a4.at=new A.bS(a7,n,r,m)
if(a5.w!==a6)return
if(a7===B.m){a5.sc_(A.eZ(o))
a5.b=u.E.a(A.eZ(o))
a5.e.cM(a4.y)
a5.r=a4.b
for(a6=s.length,a5=a5.f,i=0;i<s.length;s.length===a6||(0,A.l)(s),++i){a3=s[i]
a5.p(0,a3.a,a3)}}else{a6=a5.c
if(a6!=null){a5.b=u.E.a(A.eZ(a6))
a5.e.B(0,a4.y)}}},
Z(a){return this.M(a,null)}}
A.eN.prototype={
$1(a){return this.a.c.N(u.ez.a(a).a)},
$S:23}
A.eO.prototype={
$1(a){return!isFinite(a)},
$S:1}
A.eQ.prototype={
$0(){var t,s,r,q,p,o,n,m,l=this
for(t=l.b.b,s=t.length,r=l.a.x,q=l.c,p=0;p<t.length;t.length===s||(0,A.l)(t),++p){o=t[p]
if(!(o>=0&&o<r.length))return A.a(r,o)
n=r[o]
m=q.i(0,o)
m.toString
B.d.L(n,0,m)}t=l.d
B.d.L(t.c,0,l.e)
B.d.L(t.d,0,l.f)},
$S:7}
A.eP.prototype={
$1(a){return u.M.a(a).a===this.a.a},
$S:24}
A.eR.prototype={
$1(a){return!isFinite(a)},
$S:1}
A.eL.prototype={
$1(a){var t
A.t(a)
t=this.a.a.a.a
if(!(a>=0&&a<t.length))return A.a(t,a)
return t[a].a},
$S:25}
A.eM.prototype={
$1(a){var t=this.a.a.a.b,s=u.e8.a(a).a
if(!(s>=0&&s<t.length))return A.a(t,s)
return t[s].a},
$S:26}
A.at.prototype={
gC(){var t=this,s=A.b([t.c],u.s),r=t.d
if(r!=null)s.push(r)
if(t.e!=null)s.push("c"+t.a)
return s}}
A.eb.prototype={
gaW(){var t,s,r,q,p=u.n,o=A.b([1/0,1/0],p),n=A.b([-1/0,-1/0],p)
for(p=this.a,p=new A.Q(p,p.r,p.e,A.k(p).h("Q<2>")),t=1;p.l();){s=p.d
for(r=0;r<2;++r){q=o[r]
if(!(r<s.length))return A.a(s,r)
B.a.p(o,r,Math.min(q,s[r]))
q=n[r]
if(!(r<s.length))return A.a(s,r)
B.a.p(n,r,Math.max(q,s[r]))
t=Math.max(t,n[r]-o[r])}}for(p=this.b,p=new A.Q(p,p.r,p.e,A.k(p).h("Q<2>"));p.l();){s=p.d
if(s.b==="circle"){s=s.e
s.toString
t=Math.max(t,s)}}return t},
ap(a){var t,s,r,q,p,o,n,m,l=this.a,k=l.i(0,a.c)
k.toString
if(a.b==="circle"){l=A.M(k,u.i)
k=a.e
k.toString
l.push(k)
return l}l=l.i(0,a.d)
l.toString
t=a.e
t.toString
s=(1/t-t)/4
r=l.length
if(0>=r)return A.a(l,0)
q=l[0]
p=k.length
if(0>=p)return A.a(k,0)
o=k[0]
n=q-o
if(1>=r)return A.a(l,1)
l=l[1]
if(1>=p)return A.a(k,1)
k=k[1]
m=l-k
t=Math.abs(t)
return A.b([(o+q)/2-m*s,(k+l)/2+n*s,Math.sqrt(n*n+m*m)*(t+1/t)/4],u.n)},
bj(a,b){var t,s,r,q,p,o,n
u.H.a(a)
t=this.a
s=t.i(0,b.c)
s.toString
r=t.i(0,b.d)
t=r.length
if(0>=t)return A.a(r,0)
q=r[0]
p=s.length
if(0>=p)return A.a(s,0)
o=s[0]
if(1>=a.length)return A.a(a,1)
n=a[1]
if(1>=p)return A.a(s,1)
s=s[1]
if(1>=t)return A.a(r,1)
return(q-o)*(n-s)-(r[1]-s)*(a[0]-o)<0?-1:1},
cm(a){var t,s,r,q=1e-8/a,p=A.b([],u.eE)
for(t=this.c,s=t.length,r=0;r<t.length;t.length===s||(0,A.l)(t),++r)p.push(this.bY(t[r],1e-8,q))
return p},
bY(b1,b2,b3){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1,a2,a3,a4,a5,a6=this,a7="a",a8="b",a9="curve",b0="point"
u.a.a(b1)
t=A.N(b1.i(0,"kind"))
s=new A.eu(a6,b1)
r=new A.ey(b1)
q=new A.ev("r"+A.n(b1.i(0,"id")),b2)
p=new A.ez()
o=new A.ex()
n="v"+A.n(b1.i(0,"id"))
switch(t){case"horizontal":case"vertical":m=t==="horizontal"?1:0
return q.$3(A.b([r.$1(a7),r.$1(a8)],u.s),1,new A.ec(m))
case"parallel":case"perpendicular":l=A.M(s.$1(a7).gC(),u.N)
B.a.B(l,s.$1(a8).gC())
return q.$4$tolerance(l,1,new A.ed(t),b3)
case"collinear":l=A.M(s.$1(a7).gC(),u.N)
B.a.B(l,s.$1(a8).gC())
return q.$3(l,2,new A.ee(o))
case"equal":k=s.$1(a7)
j=s.$1(a8)
i=k.gC().length
l=A.M(k.gC(),u.N)
B.a.B(l,j.gC())
return q.$3(l,1,new A.em(k,p,j,i))
case"concentric":k=s.$1(a7)
j=s.$1(a8)
i=k.gC().length
l=A.M(k.gC(),u.N)
B.a.B(l,j.gC())
return q.$3(l,2,new A.en(p,k,j,i))
case"tangent":l={}
k=l.a=s.$1(a7)
j=l.b=s.$1(a8)
if(j.b==="line"){l.a=j
l.b=k
h=k
g=j}else{h=j
g=k}i=g.gC().length
f=A.b([g.c],u.s)
e=g.d
if(e!=null)f.push(e)
d=g.b==="circle"||h.b==="circle"?null:A.iN(new A.al(f,u.bB.a(new A.eo(l)),u.cc),u.N)
if(d!=null){c=B.a.ag(f,d)
g=A.M(l.a.gC(),u.N)
B.a.B(g,l.b.gC())
return q.$4$tolerance(g,1,new A.ep(l,c,p,i),b3)}g=l.a
if(g.b==="line"){b=a6.bj(a6.ap(l.b),l.a)
g=A.M(l.a.gC(),u.N)
B.a.B(g,l.b.gC())
return q.$3(g,1,new A.eq(l,p,i,o,b))}a=a6.ap(g)
a0=a6.ap(l.b)
if(0>=a.length)return A.a(a,0)
g=a[0]
if(0>=a0.length)return A.a(a0,0)
g=Math.pow(g-a0[0],2)
if(1>=a.length)return A.a(a,1)
h=a[1]
if(1>=a0.length)return A.a(a0,1)
a1=Math.sqrt(g+Math.pow(h-a0[1],2))
if(2>=a.length)return A.a(a,2)
h=a[2]
if(2>=a0.length)return A.a(a0,2)
g=a0[2]
a2=h>=g?1:-1
f=A.M(l.a.gC(),u.N)
B.a.B(f,l.b.gC())
return q.$3(f,1,new A.er(l,p,i,Math.abs(a1-h-g)<=Math.abs(a1-Math.abs(h-g)),a2))
case"on":a3=s.$1(a9)
l=A.b([r.$1(b0)],u.s)
B.a.B(l,a3.gC())
return q.$3(l,1,new A.es(a3,o,p))
case"midpoint":a3=s.$1(a9)
l=A.b([r.$1(b0)],u.s)
B.a.B(l,a3.gC())
return q.$3(l,2,new A.et(a3))
case"symmetric":l=A.b([r.$1(a7),r.$1(a8)],u.s)
B.a.B(l,s.$1("about").gC())
return q.$3(l,2,new A.ef(o))
case"fix":l=A.b([],u.n)
for(g=u.j.a(b1.i(0,"at")),h=g.length,a4=0;a4<g.length;g.length===h||(0,A.l)(g),++a4)l.push(A.U(g[a4]))
return q.$3(A.b([r.$1(b0)],u.s),2,new A.eg(l))
case"distance":return q.$3(A.b([r.$1(a7),r.$1(a8),n],u.s),1,new A.eh())
case"distance-x":case"distance-y":m=t==="distance-x"?0:1
l=a6.a
g=l.i(0,r.$1(a8))
if(!(m<g.length))return A.a(g,m)
g=g[m]
l=l.i(0,r.$1(a7))
if(!(m<l.length))return A.a(l,m)
b=g<l[m]?-1:1
return q.$3(A.b([r.$1(a7),r.$1(a8),n],u.s),1,new A.ei(m,b))
case"line-distance":a3=s.$1(a9)
l=a6.a.i(0,r.$1(b0))
l.toString
b=a6.bj(l,a3)
l=A.b([r.$1(b0)],u.s)
B.a.B(l,a3.gC())
l.push(n)
return q.$3(l,1,new A.ej(o,b))
case"radius":case"diameter":a3=s.$1(a9)
i=a3.gC().length
a5=t==="diameter"?0.5:1
l=A.M(a3.gC(),u.N)
l.push(n)
return q.$3(l,1,new A.ek(p,a3,i,a5))
case"angle":k=s.$1(a7)
j=s.$1(a8)
l=new A.eA(a6)
a=l.$1(k)
a0=l.$1(j)
l=a.length
if(0>=l)return A.a(a,0)
g=a[0]
if(1>=a0.length)return A.a(a0,1)
h=a0[1]
if(1>=l)return A.a(a,1)
b=g*h-a[1]*a0[0]<0?-1:1
l=A.M(k.gC(),u.N)
B.a.B(l,j.gC())
l.push(n)
return q.$4$tolerance(l,1,new A.el(b),b3)}throw A.d(A.hg("Unknown rule "+t))},
gcF(){var t,s,r,q,p,o,n=A.hq(u.N,u.H)
n.B(0,this.a)
for(t=this.b,t=new A.Q(t,t.r,t.e,A.k(t).h("Q<2>")),s=u.n;t.l();){r=t.d
q=r.e
if(q!=null)n.p(0,"c"+r.a,A.b([q],s))}for(t=this.c,r=t.length,p=0;p<t.length;t.length===r||(0,A.l)(t),++p){o=t[p]
if(o.i(0,"value")!=null)n.p(0,"v"+A.n(o.i(0,"id")),A.b([A.U(o.i(0,"value"))],s))}return n},
bz(a){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f=this,e=null
u.O.a(a)
t=f.gaW()
s=A.b([],u.bE)
for(r=f.a,q=new A.aa(r,A.k(r).h("aa<1,2>")).gv(0);q.l();){p=q.d
s.push(A.aK(!1,p.a,e,e,e,e,p.b))}for(q=f.b,q=new A.Q(q,q.r,q.e,A.k(q).h("Q<2>")),o=u.n,n=1/t;q.l();){m=q.d
l=m.b
if(l==="circle"){l=m.a
m=m.e
m.toString
m=A.b([m],o)
s.push(A.aK(!1,"c"+l,A.b([0.001],o),e,e,e,m))}else if(l==="arc"){l=m.a
m=m.e
m.toString
k=A.b([m],o)
m=m>0
j=A.b([m?1e-7:-1e4],o)
i=A.b([m?1e4:-1e-7],o)
s.push(A.aK(!1,"c"+l,j,e,A.b([n],o),i,k))}}for(q=f.c,n=q.length,h=0;h<q.length;q.length===n||(0,A.l)(q),++h){g=q[h]
if(g.i(0,"value")!=null)s.push(A.aK(!0,"v"+A.n(g.i(0,"id")),e,e,e,e,A.b([A.U(g.i(0,"value"))],o)))}for(q=J.a6(a),o=q.gv(a);o.l();){n=o.gt()
m=r.i(0,n)
m.toString
s.push(A.aK(!0,"t"+n,e,e,e,e,m))}r=u.y
o=A.M(f.cm(t),r)
for(q=q.gv(a),n=u.s;q.l();){m=q.gt()
o.push(A.d5(new A.eB(),"h"+m,A.b([m,"t"+m],n),2,1,e,1e-8,e))}return new A.cM(A.x(s,u.Y),A.x(o,r))},
cE(){return this.bz(B.w)}}
A.eu.prototype={
$1(a){var t=this.a.b.i(0,A.N(this.b.i(0,a)))
t.toString
return t},
$S:27}
A.ey.prototype={
$1(a){return"p"+A.n(this.a.i(0,a))},
$S:4}
A.ev.prototype={
$4$tolerance(a,b,c,d){var t,s,r,q
u.k.a(a)
u.A.a(c)
t=A.b1(a,A.D(a).c)
s=A.M(t,A.k(t).c)
t=A.b([],u.t)
for(r=a.length,q=0;q<a.length;a.length===r||(0,A.l)(a),++q)t.push(B.a.ag(s,a[q]))
r=d==null?this.b:d
return A.hi(new A.ew(c,t),this.a,s,b,r)},
$3(a,b,c){return this.$4$tolerance(a,b,c,null)},
$S:45}
A.ew.prototype={
$1(a){var t,s,r,q,p
u.V.a(a)
t=A.b([],u.h)
for(s=this.b,r=s.length,q=0;q<s.length;s.length===r||(0,A.l)(s),++q){p=s[q]
if(!(p>=0&&p<a.length))return A.a(a,p)
t.push(a[p])}return this.a.$1(t)},
$S:0}
A.ez.prototype={
$3(a,b,c){var t,s,r,q,p,o,n,m,l,k
u.V.a(b)
if(a.b==="circle"){t=b.length
if(!(c<t))return A.a(b,c)
s=b[c]
r=c+1
if(!(r<t))return A.a(b,r)
r=b[r]
if(0>=r.length)return A.a(r,0)
return new A.bd(s,r[0])}t=b.length
if(!(c<t))return A.a(b,c)
q=b[c]
s=c+1
if(!(s<t))return A.a(b,s)
p=b[s]
s=c+2
if(!(s<t))return A.a(b,s)
s=b[s]
if(0>=s.length)return A.a(s,0)
o=s[0]
n=A.K(p,q)
m=o.bC(-1).q(0,o).k(0,0.25)
t=a.e
t.toString
l=t<0?-1:1
if(0>=q.length)return A.a(q,0)
t=q[0]
if(0>=p.length)return A.a(p,0)
t=t.j(0,p[0]).k(0,0.5)
if(1>=n.length)return A.a(n,1)
t=t.q(0,n[1].k(0,m))
if(1>=q.length)return A.a(q,1)
s=q[1]
if(1>=p.length)return A.a(p,1)
s=s.j(0,p[1]).k(0,0.5)
if(0>=n.length)return A.a(n,0)
r=u.W
s=A.b([t,s.j(0,n[0].k(0,m))],r)
t=n.length
if(0>=t)return A.a(n,0)
k=n[0]
if(1>=t)return A.a(n,1)
return new A.bd(s,A.aw(A.b([k,n[1]],r)).k(0,o.j(0,o.bC(-1))).k(0,0.25*l))},
$S:30}
A.ex.prototype={
$3(a,b,c){var t=u.gN
t.a(a)
t.a(b)
return A.f_(A.a5(A.K(t.a(c),b)),A.K(a,b))},
$S:31}
A.ec.prototype={
$1(a){var t,s,r
u.V.a(a)
if(1>=a.length)return A.a(a,1)
t=a[1]
s=this.a
if(!(s<t.length))return A.a(t,s)
t=t[s]
r=a[0]
if(!(s<r.length))return A.a(r,s)
return A.b([t.q(0,r[s])],u.W)},
$S:0}
A.ed.prototype={
$1(a){var t,s
u.V.a(a)
if(1>=a.length)return A.a(a,1)
t=A.a5(A.K(a[1],a[0]))
if(3>=a.length)return A.a(a,3)
s=A.a5(A.K(a[3],a[2]))
return A.b([this.a==="parallel"?A.f_(t,s):A.f0(t,s)],u.W)},
$S:0}
A.ee.prototype={
$1(a){var t,s
u.V.a(a)
t=this.a
if(2>=a.length)return A.a(a,2)
s=t.$3(a[2],a[0],a[1])
if(3>=a.length)return A.a(a,3)
return A.b([s,t.$3(a[3],a[0],a[1])],u.W)},
$S:0}
A.em.prototype={
$1(a){var t,s,r,q,p,o,n=this
u.V.a(a)
t=n.a
if(t.b==="line"){if(1>=a.length)return A.a(a,1)
s=A.K(a[1],a[0])
if(3>=a.length)return A.a(a,3)
r=A.K(a[3],a[2])
t=s.length
if(0>=t)return A.a(s,0)
q=s[0]
if(1>=t)return A.a(s,1)
t=u.W
q=A.aw(A.b([q,s[1]],t))
p=r.length
if(0>=p)return A.a(r,0)
o=r[0]
if(1>=p)return A.a(r,1)
return A.b([q.q(0,A.aw(A.b([o,r[1]],t)))],t)}q=n.b
return A.b([q.$3(t,a,0).b.q(0,q.$3(n.c,a,n.d).b)],u.W)},
$S:0}
A.en.prototype={
$1(a){var t,s=this
u.V.a(a)
t=s.a
return A.K(t.$3(s.b,a,0).a,t.$3(s.c,a,s.d).a)},
$S:0}
A.eo.prototype={
$1(a){var t
A.N(a)
t=this.a.b
return a===t.c||a===t.d},
$S:32}
A.ep.prototype={
$1(a){var t,s,r,q,p=this
u.V.a(a)
t=p.b
if(!(t>=0&&t<a.length))return A.a(a,t)
s=a[t]
t=p.c
r=p.a
q=A.a5(A.K(s,t.$3(r.b,a,p.d).a))
r=r.a
if(r.b==="line"){if(1>=a.length)return A.a(a,1)
return A.b([A.f0(A.a5(A.K(a[1],a[0])),q)],u.W)}return A.b([A.f_(A.a5(A.K(s,t.$3(r,a,0).a)),q)],u.W)},
$S:0}
A.eq.prototype={
$1(a){var t,s,r,q,p,o=this
u.V.a(a)
t=o.b.$3(o.a.b,a,o.c)
s=t.a
r=t.b
q=a.length
if(0>=q)return A.a(a,0)
p=a[0]
if(1>=q)return A.a(a,1)
return A.b([J.dk(o.d.$3(s,p,a[1]),o.e).q(0,r)],u.W)},
$S:0}
A.er.prototype={
$1(a){var t,s,r,q,p,o,n,m,l,k=this
u.V.a(a)
t=k.b
s=k.a
r=t.$3(s.a,a,0)
q=r.a
p=r.b
o=t.$3(s.b,a,k.c)
n=o.a
m=o.b
l=A.K(q,n)
s=l.length
if(0>=s)return A.a(l,0)
t=l[0]
if(1>=s)return A.a(l,1)
s=u.W
t=A.aw(A.b([t,l[1]],s))
return A.b([t.q(0,k.d?p.j(0,m):p.q(0,m).k(0,k.e))],s)},
$S:0}
A.es.prototype={
$1(a){var t,s,r,q,p,o,n
u.V.a(a)
t=this.a
if(t.b==="line"){t=a.length
if(0>=t)return A.a(a,0)
s=a[0]
if(1>=t)return A.a(a,1)
r=a[1]
if(2>=t)return A.a(a,2)
return A.b([this.b.$3(s,r,a[2])],u.W)}q=this.c.$3(t,a,1)
p=q.a
o=q.b
if(0>=a.length)return A.a(a,0)
n=A.K(a[0],p)
t=n.length
if(0>=t)return A.a(n,0)
s=n[0]
if(1>=t)return A.a(n,1)
t=u.W
return A.b([A.aw(A.b([s,n[1]],t)).q(0,o)],t)},
$S:0}
A.et.prototype={
$1(a){var t,s,r,q,p,o,n,m
u.V.a(a)
t=a.length
if(1>=t)return A.a(a,1)
s=a[1]
if(2>=t)return A.a(a,2)
r=a[2]
q=A.K(r,s)
if(0>=s.length)return A.a(s,0)
t=s[0]
if(0>=r.length)return A.a(r,0)
t=t.j(0,r[0]).k(0,0.5)
if(1>=s.length)return A.a(s,1)
p=s[1]
if(1>=r.length)return A.a(r,1)
o=u.W
n=A.b([t,p.j(0,r[1]).k(0,0.5)],o)
if(this.a.b==="line"){if(0>=a.length)return A.a(a,0)
return A.K(a[0],n)}if(3>=a.length)return A.a(a,3)
t=a[3]
if(0>=t.length)return A.a(t,0)
m=t[0]
t=a[0]
if(0>=t.length)return A.a(t,0)
t=t[0].q(0,n[0])
if(1>=q.length)return A.a(q,1)
t=t.q(0,q[1].k(0,m).k(0,0.5))
if(0>=a.length)return A.a(a,0)
p=a[0]
if(1>=p.length)return A.a(p,1)
p=p[1].q(0,n[1])
if(0>=q.length)return A.a(q,0)
return A.b([t,p.j(0,q[0].k(0,m).k(0,0.5))],o)},
$S:0}
A.ef.prototype={
$1(a){var t,s,r,q,p
u.V.a(a)
t=this.a
s=a.length
if(0>=s)return A.a(a,0)
r=a[0]
if(2>=s)return A.a(a,2)
q=a[2]
if(3>=s)return A.a(a,3)
q=t.$3(r,q,a[3])
r=a.length
if(1>=r)return A.a(a,1)
s=a[1]
if(2>=r)return A.a(a,2)
p=a[2]
if(3>=r)return A.a(a,3)
p=J.is(q,t.$3(s,p,a[3]))
if(3>=a.length)return A.a(a,3)
s=A.a5(A.K(a[3],a[2]))
if(1>=a.length)return A.a(a,1)
return A.b([p,A.f0(s,A.K(a[1],a[0]))],u.W)},
$S:0}
A.eg.prototype={
$1(a){var t,s,r
u.V.a(a)
if(0>=a.length)return A.a(a,0)
t=a[0]
if(0>=t.length)return A.a(t,0)
t=t[0]
s=this.a
if(0>=s.length)return A.a(s,0)
t=t.q(0,s[0])
if(0>=a.length)return A.a(a,0)
r=a[0]
if(1>=r.length)return A.a(r,1)
r=r[1]
if(1>=s.length)return A.a(s,1)
return A.b([t,r.q(0,s[1])],u.W)},
$S:0}
A.eh.prototype={
$1(a){var t,s,r,q
u.V.a(a)
if(1>=a.length)return A.a(a,1)
t=A.K(a[1],a[0])
s=t.length
if(0>=s)return A.a(t,0)
r=t[0]
if(1>=s)return A.a(t,1)
s=u.W
r=A.aw(A.b([r,t[1]],s))
if(2>=a.length)return A.a(a,2)
q=a[2]
if(0>=q.length)return A.a(q,0)
return A.b([r.q(0,q[0])],s)},
$S:0}
A.ei.prototype={
$1(a){var t,s,r
u.V.a(a)
if(1>=a.length)return A.a(a,1)
t=a[1]
s=this.a
if(!(s<t.length))return A.a(t,s)
t=t[s]
r=a[0]
if(!(s<r.length))return A.a(r,s)
s=t.q(0,r[s]).k(0,this.b)
if(2>=a.length)return A.a(a,2)
r=a[2]
if(0>=r.length)return A.a(r,0)
return A.b([s.q(0,r[0])],u.W)},
$S:0}
A.ej.prototype={
$1(a){var t,s,r
u.V.a(a)
t=a.length
if(0>=t)return A.a(a,0)
s=a[0]
if(1>=t)return A.a(a,1)
r=a[1]
if(2>=t)return A.a(a,2)
r=J.dk(this.a.$3(s,r,a[2]),this.b)
if(3>=a.length)return A.a(a,3)
s=a[3]
if(0>=s.length)return A.a(s,0)
return A.b([r.q(0,s[0])],u.W)},
$S:0}
A.ek.prototype={
$1(a){var t,s,r=this
u.V.a(a)
t=r.a.$3(r.b,a,0).b
s=r.c
if(!(s<a.length))return A.a(a,s)
s=a[s]
if(0>=s.length)return A.a(s,0)
return A.b([t.q(0,s[0].k(0,r.d))],u.W)},
$S:0}
A.eA.prototype={
$1(a){var t,s,r=this.a.a,q=a.d,p=r.i(0,q)
if(0>=p.length)return A.a(p,0)
p=p[0]
t=a.c
s=r.i(0,t)
if(0>=s.length)return A.a(s,0)
s=s[0]
q=r.i(0,q)
if(1>=q.length)return A.a(q,1)
q=q[1]
t=r.i(0,t)
if(1>=t.length)return A.a(t,1)
return A.b([p-s,q-t[1]],u.n)},
$S:33}
A.el.prototype={
$1(a){var t,s,r,q,p
u.V.a(a)
if(1>=a.length)return A.a(a,1)
t=A.a5(A.K(a[1],a[0]))
if(3>=a.length)return A.a(a,3)
s=A.a5(A.K(a[3],a[2]))
r=A.f_(t,s).k(0,this.a).br(A.f0(t,s))
if(4>=a.length)return A.a(a,4)
q=a[4]
if(0>=q.length)return A.a(q,0)
p=r.q(0,q[0].k(0,0.017453292519943295))
while(p.a>3.141592653589793)p=p.q(0,6.283185307179586)
while(p.a<-3.141592653589793)p=p.j(0,6.283185307179586)
return A.b([p],u.W)},
$S:0}
A.eB.prototype={
$1(a){var t,s
u.V.a(a)
t=a.length
if(0>=t)return A.a(a,0)
s=a[0]
if(1>=t)return A.a(a,1)
return A.K(s,a[1])},
$S:0}
A.fm.prototype={
$2(a,b){var t,s,r,q
A.N(a)
t=A.b([],u.n)
for(u.j.a(b),r=b.length,q=0;q<b.length;b.length===r||(0,A.l)(b),++q){s=b[q]
J.af(t,A.U(s))}return new A.w("p"+a,t,u.d8)},
$S:34}
A.fp.prototype={
$2$wish(a,b){var t,s,r,q,p,o,n,m,l,k,j=this
u.O.a(a)
t=A.k_(j.a,j.b,a)
for(o=j.c,o=new A.aa(o,A.k(o).h("aa<1,2>")).gv(0),n=j.d;o.l();){m=o.d
m.toString
s=m
m=s.a
l=n.i(0,s.a)
if(l==null)l=s.b
t.aU(m,l)}for(o=J.a6(a),m=o.gv(a);m.l();){r=m.gt()
l=A.n(r)
k=n.i(0,r)
k.toString
t.aU("t"+l,k)}o=o.gH(a)?100:30
q=A.b([],u.u)
if(b)for(n=new A.aa(n,A.k(n).h("aa<1,2>")).gv(0);n.l();){m=n.d
m.toString
p=m
J.af(q,A.fC(null,p.a,p.b,1))}return t.aX(new A.bR(o,1000,0.001,1e-8,1e-14,1e-14,1e-10,1,262144),q,j.e)},
$1(a){return this.$2$wish(a,!1)},
$S:35}
A.fn.prototype={
$2(a,b){var t,s
A.N(a)
t=J.h4(u.H.a(b),0,new A.fl(),u.i)
s=t
if(typeof s!=="number")return s.V()
if(s>0.000001)B.a.n(this.a,new A.w(B.j.a5(a,1),t,u.U))},
$S:12}
A.fl.prototype={
$2(a,b){return Math.max(A.am(a),Math.abs(A.am(b)))},
$S:3}
A.fo.prototype={
$2(a,b){var t=u.U
t.a(a)
return B.n.T(t.a(b).b,a.b)},
$S:38}
A.f4.prototype={
$2(a,b){return Math.max(A.am(a),Math.abs(b))},
$S:3}
A.f5.prototype={
$1(a){var t
A.t(a)
t=this.a
if(a!==t.b){t=t.a
if(!(a>=0&&a<t.length))return A.a(t,a)
t=Math.abs(t[a])<0.000001}else t=!0
return t},
$S:2}
A.f6.prototype={
$2(a,b){return A.hk(b,u.S).aa(0,new A.f7(this.a,this.b,a))},
$S:39}
A.f7.prototype={
$1(a){var t
A.t(a)
t=this.b.i(0,this.c)
t.toString
return this.a.X(0,t+a)},
$S:2}
A.fw.prototype={
$1(a){var t=this.a,s=t.length
if(!(a>=0&&a<s))return A.a(t,a)
return new A.bN(t[a],t[B.f.bH(a+1,s)])},
$S:40}
A.fr.prototype={
$1(a){var t,s,r,q,p,o,n
u.V.a(a)
q=this.a
p=q.length
if(0>=p)return A.a(q,0)
o=q[0]
n=a.length
if(!(o>=0&&o<n))return A.a(a,o)
t=a[o]
if(1>=p)return A.a(q,1)
o=q[1]
if(!(o>=0&&o<n))return A.a(a,o)
s=a[o]
if(2>=p)return A.a(q,2)
q=q[2]
if(!(q>=0&&q<n))return A.a(a,q)
r=a[q]
return A.b([J.c(t,0).q(0,J.c(s,0).j(0,J.c(r,0)).k(0,0.5)),J.c(t,1).q(0,J.c(s,1).j(0,J.c(r,1)).k(0,0.5))],u.W)},
$S:0}
A.fs.prototype={
$1(a){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e
u.V.a(a)
i=this.a
h=i.length
if(0>=h)return A.a(i,0)
g=i[0]
f=a.length
if(!(g>=0&&g<f))return A.a(a,g)
t=a[g]
if(1>=h)return A.a(i,1)
g=i[1]
if(!(g>=0&&g<f))return A.a(a,g)
s=a[g]
if(2>=h)return A.a(i,2)
g=i[2]
if(!(g>=0&&g<f))return A.a(a,g)
r=a[g]
if(3>=h)return A.a(i,3)
i=i[3]
if(!(i>=0&&i<f))return A.a(a,i)
q=a[i]
p=J.c(q,0).q(0,J.c(r,0))
o=J.c(q,1).q(0,J.c(r,1))
i=J.dk(p,p).j(0,J.dk(o,o))
e=Math.sqrt(i.a)
n=i.bn(e,0.5/e)
m=J.c(t,0).j(0,J.c(s,0)).k(0,0.5)
l=J.c(t,1).j(0,J.c(s,1)).k(0,0.5)
k=J.dl(m,J.c(r,0)).k(0,o).q(0,J.dl(l,J.c(r,1)).k(0,p)).aT(0,n)
j=J.c(s,0).q(0,J.c(t,0)).k(0,p).j(0,J.c(s,1).q(0,J.c(t,1)).k(0,o)).aT(0,n)
return A.b([k,j],u.W)},
$S:0}
A.ft.prototype={
$1(a){var t,s,r,q,p,o,n,m,l,k,j,i
u.V.a(a)
l=this.a
k=l.length
if(0>=k)return A.a(l,0)
j=l[0]
i=a.length
if(!(j>=0&&j<i))return A.a(a,j)
t=a[j]
if(1>=k)return A.a(l,1)
j=l[1]
if(!(j>=0&&j<i))return A.a(a,j)
s=a[j]
if(2>=k)return A.a(l,2)
j=l[2]
if(!(j>=0&&j<i))return A.a(a,j)
r=a[j]
if(3>=k)return A.a(l,3)
l=l[3]
if(!(l>=0&&l<i))return A.a(a,l)
q=a[l]
l=this.b
p=J.c(t,0).j(0,J.c(s,0)).k(0,0.5).q(0,J.c(s,1).q(0,J.c(t,1)).k(0,l))
o=J.c(t,1).j(0,J.c(s,1)).k(0,0.5).j(0,J.c(s,0).q(0,J.c(t,0)).k(0,l))
l=this.c
n=J.c(r,0).j(0,J.c(q,0)).k(0,0.5).q(0,J.c(q,1).q(0,J.c(r,1)).k(0,l))
m=J.c(r,1).j(0,J.c(q,1)).k(0,0.5).j(0,J.c(q,0).q(0,J.c(r,0)).k(0,l))
return A.b([J.dl(p,n),J.dl(o,m)],u.W)},
$S:0}
A.fu.prototype={
$2(a,b){var t,s,r
A.N(a)
u.H.a(b)
if(!B.j.bJ(a,"constraint"))return
t=A.iY(B.j.a5(a,10),null)
if(t==null)return
s=J.h4(b,0,new A.fq(),u.i)
r=s
if(typeof r!=="number")return r.V()
if(r>0.000001)B.a.n(this.a,new A.w(t,s,u.B))},
$S:12}
A.fq.prototype={
$2(a,b){return Math.max(A.am(a),Math.abs(A.am(b)))},
$S:3}
A.fv.prototype={
$2(a,b){var t=u.B
t.a(a)
return B.n.T(t.a(b).b,a.b)},
$S:41}
A.fg.prototype={
$1(a){return A.ky(A.N(a))},
$S:4}
A.fh.prototype={
$1(a){return A.kz(A.N(a))},
$S:4};(function aliases(){var t=J.aN.prototype
t.bL=t.m
t=A.F.prototype
t.b0=t.aV})();(function installTearOffs(){var t=hunkHelpers._static_2,s=hunkHelpers._static_0,r=hunkHelpers._static_1,q=hunkHelpers._instance_0u,p=hunkHelpers.installStaticTearOff
t(J,"jI","iQ",42)
s(A,"jV","iW",8)
r(A,"kb","jx",5)
r(A,"i4","j2",9)
q(A.de.prototype,"gbD","bE",7)
r(A,"kB","jv",43)
r(A,"kA","ju",44)
q(A.db.prototype,"gaI","ci",22)
p(A,"kv",2,null,["$1$2","$2"],["i8",function(a,b){return A.i8(a,b,u.o)}],29,0)})();(function inheritance(){var t=hunkHelpers.mixin,s=hunkHelpers.inherit,r=hunkHelpers.inheritMany
s(A.A,null)
r(A.A,[A.fF,J.cQ,A.c7,J.aW,A.B,A.e3,A.h,A.aj,A.c0,A.b6,A.bM,A.ah,A.aG,A.bu,A.bG,A.Z,A.b9,A.aQ,A.e8,A.dZ,A.E,A.dU,A.ar,A.Q,A.c_,A.ak,A.d7,A.eU,A.bg,A.da,A.bb,A.F,A.ct,A.cD,A.cF,A.eG,A.aY,A.eC,A.cU,A.c8,A.eD,A.cK,A.w,A.c4,A.e7,A.bw,A.cJ,A.o,A.e4,A.L,A.cG,A.cZ,A.cy,A.dK,A.b_,A.cl,A.d_,A.eT,A.eS,A.df,A.bz,A.de,A.dc,A.dd,A.b5,A.bQ,A.dN,A.bN,A.bP,A.dx,A.cL,A.ay,A.a8,A.cM,A.dm,A.bR,A.bO,A.cN,A.dJ,A.aZ,A.bS,A.cO,A.bf,A.b8,A.cu,A.eX,A.eJ,A.aS,A.eI,A.db,A.at,A.eb])
r(J.cQ,[J.bV,J.bW,J.bY,J.bo,J.bq,J.b0,J.aM])
r(J.bY,[J.aN,J.p,A.bv,A.c3])
r(J.aN,[J.cV,J.aF,J.aA])
s(J.cR,A.c7)
s(J.dP,J.p)
r(J.b0,[J.bn,J.bX])
r(A.B,[A.br,A.cc,A.cS,A.d3,A.cY,A.d6,A.bZ,A.cz,A.an,A.ce,A.d2,A.c9,A.cE])
r(A.h,[A.v,A.b2,A.al,A.cg,A.au])
r(A.v,[A.I,A.bL,A.a0,A.ai,A.aa])
r(A.I,[A.ca,A.a2,A.d9,A.cf])
s(A.bK,A.b2)
r(A.aG,[A.bx,A.by])
s(A.bd,A.bx)
s(A.be,A.by)
s(A.bB,A.bu)
s(A.cd,A.bB)
s(A.bH,A.cd)
r(A.Z,[A.cC,A.cP,A.cB,A.d1,A.fc,A.fe,A.dW,A.fj,A.fk,A.f3,A.e5,A.dA,A.dB,A.dE,A.dC,A.dD,A.dz,A.dy,A.dF,A.dG,A.dL,A.dM,A.ea,A.du,A.dn,A.dq,A.dH,A.dI,A.eN,A.eO,A.eP,A.eR,A.eL,A.eM,A.eu,A.ey,A.ev,A.ew,A.ez,A.ex,A.ec,A.ed,A.ee,A.em,A.en,A.eo,A.ep,A.eq,A.er,A.es,A.et,A.ef,A.eg,A.eh,A.ei,A.ej,A.ek,A.eA,A.el,A.eB,A.fp,A.f5,A.f7,A.fw,A.fr,A.fs,A.ft,A.fg,A.fh])
r(A.cC,[A.dw,A.dQ,A.fd,A.dV,A.dY,A.eH,A.f2,A.e6,A.f1,A.dv,A.fm,A.fn,A.fl,A.fo,A.f4,A.f6,A.fu,A.fq,A.fv])
s(A.aX,A.bG)
r(A.aQ,[A.bI,A.cm])
s(A.bJ,A.bI)
s(A.bm,A.cP)
r(A.cB,[A.e_,A.dp,A.dr,A.ds,A.dt,A.eQ])
s(A.c5,A.cc)
r(A.d1,[A.d0,A.bk])
r(A.E,[A.aB,A.d8])
s(A.as,A.c3)
r(A.as,[A.ch,A.cj])
s(A.ci,A.ch)
s(A.b3,A.ci)
s(A.ck,A.cj)
s(A.b4,A.ck)
s(A.c1,A.b3)
s(A.c2,A.b4)
s(A.bA,A.d6)
s(A.ba,A.cm)
s(A.cT,A.bZ)
s(A.dR,A.cD)
r(A.cF,[A.dT,A.dS])
s(A.eF,A.eG)
r(A.an,[A.c6,A.bT])
r(A.eC,[A.ao,A.az,A.ap])
r(A.bz,[A.co,A.cn])
s(A.cI,A.cL)
s(A.b7,A.a8)
t(A.ch,A.F)
t(A.ci,A.ah)
t(A.cj,A.F)
t(A.ck,A.ah)
t(A.bB,A.ct)})()
var v={G:typeof self!="undefined"?self:globalThis,typeUniverse:{eC:new Map(),tR:{},eT:{},tPV:{},sEA:[]},mangledGlobalNames:{e:"int",i:"double",Y:"num",j:"String",r:"bool",c4:"Null",f:"List",A:"Object",S:"Map",a9:"JSObject"},mangledNames:{},types:["f<o>(f<f<o>>)","r(i)","r(e)","i(i,i)","j(j)","@(@)","~(A?,A?)","~()","e()","e(e)","f<e>()","aP<e>()","~(j,f<i>)","~(f<P>,P,f<P>?)","@(@,j)","b_(P,e,ao[e?])","e(e,P)","~(e)","cl({cancelled:r,finite:r,iterationLimit:r})","i(e,e)","L(ao)","e(e,b8)","r()","r(aS)","r(aZ)","j(e)","j(bf)","at(j)","r(e,e)","0^(0^,0^)<Y>","+(f<o>,o)(at,f<f<o>>,e)","o(f<o>,f<o>,f<o>)","r(j)","f<i>(at)","w<j,f<i>>(j,@)","bS(h<j>{wish:r})","@(j)","~(@,@)","e(w<j,i>,w<j,i>)","r(j,e)","bN(e)","e(w<e,i>,w<e,i>)","e(@,@)","ay(ay)","a8(a8)","a8(f<j>,e,f<o>(f<f<o>>){tolerance:i?})"],interceptorsByTag:null,leafTags:null,arrayRti:Symbol("$ti"),rttc:{"2;":(a,b)=>c=>c instanceof A.bd&&a.b(c.a)&&b.b(c.b),"3;":(a,b,c)=>d=>d instanceof A.be&&a.b(d.a)&&b.b(d.b)&&c.b(d.c)}}
A.jl(v.typeUniverse,JSON.parse('{"aA":"aN","cV":"aN","aF":"aN","kI":"bv","bV":{"r":[],"a3":[]},"bW":{"a3":[]},"bY":{"a9":[]},"aN":{"a9":[]},"p":{"f":["1"],"v":["1"],"a9":[],"h":["1"],"aq":["1"]},"cR":{"c7":[]},"dP":{"p":["1"],"f":["1"],"v":["1"],"a9":[],"h":["1"],"aq":["1"]},"aW":{"H":["1"]},"b0":{"i":[],"Y":[],"ag":["Y"]},"bn":{"i":[],"e":[],"Y":[],"ag":["Y"],"a3":[]},"bX":{"i":[],"Y":[],"ag":["Y"],"a3":[]},"aM":{"j":[],"ag":["j"],"hs":[],"aq":["@"],"a3":[]},"br":{"B":[]},"v":{"h":["1"]},"I":{"v":["1"],"h":["1"]},"ca":{"I":["1"],"v":["1"],"h":["1"],"I.E":"1","h.E":"1"},"aj":{"H":["1"]},"b2":{"h":["2"],"h.E":"2"},"bK":{"b2":["1","2"],"v":["2"],"h":["2"],"h.E":"2"},"c0":{"H":["2"]},"a2":{"I":["2"],"v":["2"],"h":["2"],"I.E":"2","h.E":"2"},"al":{"h":["1"],"h.E":"1"},"b6":{"H":["1"]},"bL":{"v":["1"],"h":["1"],"h.E":"1"},"bM":{"H":["1"]},"bd":{"bx":[],"aG":[]},"be":{"by":[],"aG":[]},"bH":{"cd":["1","2"],"bB":["1","2"],"bu":["1","2"],"ct":["1","2"],"S":["1","2"]},"bG":{"S":["1","2"]},"aX":{"bG":["1","2"],"S":["1","2"]},"cg":{"h":["1"],"h.E":"1"},"b9":{"H":["1"]},"bI":{"aQ":["1"],"aP":["1"],"v":["1"],"h":["1"]},"bJ":{"bI":["1"],"aQ":["1"],"aP":["1"],"v":["1"],"h":["1"]},"cP":{"Z":[],"ax":[]},"bm":{"Z":[],"ax":[]},"c5":{"B":[]},"cS":{"B":[]},"d3":{"B":[]},"Z":{"ax":[]},"cB":{"Z":[],"ax":[]},"cC":{"Z":[],"ax":[]},"d1":{"Z":[],"ax":[]},"d0":{"Z":[],"ax":[]},"bk":{"Z":[],"ax":[]},"cY":{"B":[]},"aB":{"E":["1","2"],"hp":["1","2"],"S":["1","2"],"E.K":"1","E.V":"2"},"a0":{"v":["1"],"h":["1"],"h.E":"1"},"ar":{"H":["1"]},"ai":{"v":["1"],"h":["1"],"h.E":"1"},"Q":{"H":["1"]},"aa":{"v":["w<1,2>"],"h":["w<1,2>"],"h.E":"w<1,2>"},"c_":{"H":["w<1,2>"]},"bx":{"aG":[]},"by":{"aG":[]},"bv":{"a9":[],"a3":[]},"c3":{"a9":[]},"as":{"bp":["1"],"a9":[],"aq":["1"]},"b3":{"F":["i"],"as":["i"],"f":["i"],"bp":["i"],"v":["i"],"a9":[],"aq":["i"],"h":["i"],"ah":["i"]},"b4":{"F":["e"],"as":["e"],"f":["e"],"bp":["e"],"v":["e"],"a9":[],"aq":["e"],"h":["e"],"ah":["e"]},"c1":{"b3":[],"P":[],"F":["i"],"as":["i"],"f":["i"],"bp":["i"],"v":["i"],"a9":[],"aq":["i"],"h":["i"],"ah":["i"],"a3":[],"F.E":"i","ah.E":"i"},"c2":{"b4":[],"fD":[],"F":["e"],"as":["e"],"f":["e"],"bp":["e"],"v":["e"],"a9":[],"aq":["e"],"h":["e"],"ah":["e"],"a3":[],"F.E":"e","ah.E":"e"},"d6":{"B":[]},"bA":{"B":[]},"bg":{"H":["1"]},"au":{"h":["1"],"h.E":"1"},"ba":{"aQ":["1"],"aP":["1"],"v":["1"],"h":["1"]},"bb":{"H":["1"]},"E":{"S":["1","2"]},"bu":{"S":["1","2"]},"cd":{"bB":["1","2"],"bu":["1","2"],"ct":["1","2"],"S":["1","2"]},"aQ":{"aP":["1"],"v":["1"],"h":["1"]},"cm":{"aQ":["1"],"aP":["1"],"v":["1"],"h":["1"]},"d8":{"E":["j","@"],"S":["j","@"],"E.K":"j","E.V":"@"},"d9":{"I":["j"],"v":["j"],"h":["j"],"I.E":"j","h.E":"j"},"bZ":{"B":[]},"cT":{"B":[]},"i":{"Y":[],"ag":["Y"]},"aY":{"ag":["aY"]},"e":{"Y":[],"ag":["Y"]},"f":{"v":["1"],"h":["1"]},"Y":{"ag":["Y"]},"aP":{"v":["1"],"h":["1"]},"j":{"ag":["j"],"hs":[]},"cz":{"B":[]},"cc":{"B":[]},"an":{"B":[]},"c6":{"B":[]},"bT":{"B":[]},"ce":{"B":[]},"d2":{"B":[]},"c9":{"B":[]},"cE":{"B":[]},"cU":{"B":[]},"c8":{"B":[]},"cf":{"I":["1"],"v":["1"],"h":["1"],"I.E":"1","h.E":"1"},"bw":{"j0":[]},"cG":{"bl":[]},"cZ":{"bl":[]},"cy":{"bl":[]},"d_":{"bl":[]},"co":{"bz":[]},"cn":{"bz":[]},"cI":{"cL":[]},"b7":{"a8":[]},"fD":{"f":["e"],"v":["e"],"h":["e"]},"P":{"f":["i"],"v":["i"],"h":["i"]}}'))
A.jk(v.typeUniverse,JSON.parse('{"v":1,"as":1,"cm":1,"cD":2,"cF":2}'))
var u=(function rtii(){var t=A.aJ
return{c:t("ag<@>"),d:t("aY"),D:t("v<@>"),G:t("B"),q:t("P"),Z:t("ax"),M:t("aZ"),Y:t("ay"),y:t("a8"),r:t("h<bO>"),O:t("h<j>"),l:t("h<i>"),hf:t("h<@>"),hb:t("h<e>"),W:t("p<o>"),w:t("p<P>"),gA:t("p<aZ>"),bE:t("p<ay>"),u:t("p<bO>"),fD:t("p<bQ>"),eE:t("p<a8>"),h:t("p<f<o>>"),gm:t("p<f<P>>"),gy:t("p<f<i>>"),x:t("p<f<e>>"),df:t("p<w<j,i>>"),dx:t("p<w<e,i>>"),c7:t("p<S<j,@>>"),eR:t("p<S<e,e>>"),gn:t("p<+(e,P)>"),s:t("p<j>"),ai:t("p<b8>"),e2:t("p<aS>"),eq:t("p<bf>"),d3:t("p<cu>"),n:t("p<i>"),b:t("p<@>"),t:t("p<e>"),e:t("aq<@>"),T:t("bW"),m:t("a9"),R:t("aA"),aU:t("bp<@>"),gN:t("f<o>"),A:t("f<o>(f<f<o>>)"),E:t("f<P>"),V:t("f<f<o>>"),k:t("f<j>"),Q:t("f<aS>"),aL:t("f<cu>"),H:t("f<i>"),j:t("f<@>"),L:t("f<e>"),U:t("w<j,i>"),B:t("w<e,i>"),d8:t("w<j,f<i>>"),a:t("S<j,@>"),eO:t("S<@,@>"),bS:t("S<e,e>"),d4:t("b3"),eB:t("b4"),P:t("c4"),K:t("A"),gT:t("kJ"),bQ:t("+()"),f:t("aP<e>"),N:t("j"),dm:t("a3"),ak:t("aF"),cc:t("al<j>"),dD:t("al<e>"),J:t("b8"),gj:t("at"),ez:t("aS"),e8:t("bf"),p:t("au<e>"),v:t("r"),bB:t("r(j)"),fT:t("r(e)"),i:t("i"),z:t("@"),S:t("e"),eH:t("hh<c4>?"),an:t("a9?"),C:t("f<P>?"),fG:t("f<i>?"),bM:t("f<@>?"),_:t("S<j,@>?"),X:t("A?"),dk:t("j?"),g:t("da?"),fQ:t("r?"),F:t("r()?"),I:t("i?"),h6:t("e?"),cg:t("Y?"),o:t("Y"),cA:t("~(j,@)")}})();(function constants(){var t=hunkHelpers.makeConstList
B.a4=J.cQ.prototype
B.a=J.p.prototype
B.v=J.bV.prototype
B.f=J.bn.prototype
B.n=J.b0.prototype
B.j=J.aM.prototype
B.a5=J.aA.prototype
B.a6=J.bY.prototype
B.d=A.c1.prototype
B.D=A.c2.prototype
B.F=J.cV.prototype
B.y=J.aF.prototype
B.H=new A.bm(A.kv(),A.aJ("bm<i>"))
B.T=new A.d_()
B.I=new A.cy()
B.J=new A.cG()
B.K=new A.bM(A.aJ("bM<0&>"))
B.A=function getTagFallback(o) {
  var s = Object.prototype.toString.call(o);
  return s.substring(8, s.length - 1);
}
B.L=function() {
  var toStringFunction = Object.prototype.toString;
  function getTag(o) {
    var s = toStringFunction.call(o);
    return s.substring(8, s.length - 1);
  }
  function getUnknownTag(object, tag) {
    if (/^HTML[A-Z].*Element$/.test(tag)) {
      var name = toStringFunction.call(object);
      if (name == "[object Object]") return null;
      return "HTMLElement";
    }
  }
  function getUnknownTagGenericBrowser(object, tag) {
    if (object instanceof HTMLElement) return "HTMLElement";
    return getUnknownTag(object, tag);
  }
  function prototypeForTag(tag) {
    if (typeof window == "undefined") return null;
    if (typeof window[tag] == "undefined") return null;
    var constructor = window[tag];
    if (typeof constructor != "function") return null;
    return constructor.prototype;
  }
  function discriminator(tag) { return null; }
  var isBrowser = typeof HTMLElement == "function";
  return {
    getTag: getTag,
    getUnknownTag: isBrowser ? getUnknownTagGenericBrowser : getUnknownTag,
    prototypeForTag: prototypeForTag,
    discriminator: discriminator };
}
B.Q=function(getTagFallback) {
  return function(hooks) {
    if (typeof navigator != "object") return hooks;
    var userAgent = navigator.userAgent;
    if (typeof userAgent != "string") return hooks;
    if (userAgent.indexOf("DumpRenderTree") >= 0) return hooks;
    if (userAgent.indexOf("Chrome") >= 0) {
      function confirm(p) {
        return typeof window == "object" && window[p] && window[p].name == p;
      }
      if (confirm("Window") && confirm("HTMLElement")) return hooks;
    }
    hooks.getTag = getTagFallback;
  };
}
B.M=function(hooks) {
  if (typeof dartExperimentalFixupGetTag != "function") return hooks;
  hooks.getTag = dartExperimentalFixupGetTag(hooks.getTag);
}
B.P=function(hooks) {
  if (typeof navigator != "object") return hooks;
  var userAgent = navigator.userAgent;
  if (typeof userAgent != "string") return hooks;
  if (userAgent.indexOf("Firefox") == -1) return hooks;
  var getTag = hooks.getTag;
  var quickMap = {
    "BeforeUnloadEvent": "Event",
    "DataTransfer": "Clipboard",
    "GeoGeolocation": "Geolocation",
    "Location": "!Location",
    "WorkerMessageEvent": "MessageEvent",
    "XMLDocument": "!Document"};
  function getTagFirefox(o) {
    var tag = getTag(o);
    return quickMap[tag] || tag;
  }
  hooks.getTag = getTagFirefox;
}
B.O=function(hooks) {
  if (typeof navigator != "object") return hooks;
  var userAgent = navigator.userAgent;
  if (typeof userAgent != "string") return hooks;
  if (userAgent.indexOf("Trident/") == -1) return hooks;
  var getTag = hooks.getTag;
  var quickMap = {
    "BeforeUnloadEvent": "Event",
    "DataTransfer": "Clipboard",
    "HTMLDDElement": "HTMLElement",
    "HTMLDTElement": "HTMLElement",
    "HTMLPhraseElement": "HTMLElement",
    "Position": "Geoposition"
  };
  function getTagIE(o) {
    var tag = getTag(o);
    var newTag = quickMap[tag];
    if (newTag) return newTag;
    if (tag == "Object") {
      if (window.DataView && (o instanceof window.DataView)) return "DataView";
    }
    return tag;
  }
  function prototypeForTagIE(tag) {
    var constructor = window[tag];
    if (constructor == null) return null;
    return constructor.prototype;
  }
  hooks.getTag = getTagIE;
  hooks.prototypeForTag = prototypeForTagIE;
}
B.N=function(hooks) {
  var getTag = hooks.getTag;
  var prototypeForTag = hooks.prototypeForTag;
  function getTagFixed(o) {
    var tag = getTag(o);
    if (tag == "Document") {
      if (!!o.xmlVersion) return "!Document";
      return "!HTMLDocument";
    }
    return tag;
  }
  function prototypeForTagFixed(tag) {
    if (tag == "Document") return null;
    return prototypeForTag(tag);
  }
  hooks.getTag = getTagFixed;
  hooks.prototypeForTag = prototypeForTagFixed;
}
B.z=function(hooks) { return hooks; }

B.i=new A.dR()
B.R=new A.cU()
B.p=new A.e3()
B.S=new A.cZ()
B.b=new A.dc()
B.q=new A.dd()
B.r=new A.df()
B.t=new A.cK("")
B.e=new A.ao(0,"converged")
B.k=new A.ao(1,"iterationLimit")
B.l=new A.ao(2,"cancelled")
B.c=new A.ao(3,"numericalFailure")
B.U=new A.cN(64,16,30,1000,1e-8,1e-7,1e-10,1/0)
B.V=new A.ap(0,"targetReached")
B.B=new A.ap(1,"stationary")
B.W=new A.ap(2,"noProgress")
B.X=new A.ap(3,"iterationLimit")
B.Y=new A.ap(4,"cancelled")
B.Z=new A.ap(5,"deadlineExceeded")
B.a_=new A.ap(6,"numericalFailure")
B.a0=new A.ap(7,"staleRevision")
B.a1=new A.bR(100,1000,0.001,1e-8,1e-14,1e-14,1e-10,96,262144)
B.m=new A.az(0,"satisfied")
B.u=new A.az(1,"iterationLimit")
B.a2=new A.az(2,"cancelled")
B.a3=new A.az(3,"deadlineExceeded")
B.o=new A.az(4,"stalled")
B.h=new A.az(5,"numericalFailure")
B.C=new A.az(6,"staleRevision")
B.a7=new A.dS(null)
B.a8=new A.dT(null)
B.aj=t([],u.u)
B.w=t([],u.s)
B.x=t([],u.t)
B.E={}
B.a9=new A.aX(B.E,[],A.aJ("aX<j,@>"))
B.aa=new A.be(0,0,0)
B.G=new A.bJ(B.E,0,A.aJ("bJ<e>"))
B.ab=A.fx("kF")
B.ac=A.fx("P")
B.ad=A.fx("fD")
B.ae=A.fx("A")
B.af=new A.b5(0,0,0)
B.ag=new A.b5(0,0,1)
B.ah=new A.b5(0,1,0)
B.ai=new A.b5(1,0,0)})();(function staticFields(){$.eE=null
$.ab=A.b([],A.aJ("p<A>"))
$.ht=null
$.e0=0
$.e1=A.jV()
$.h9=null
$.h8=null
$.i6=null
$.i2=null
$.ib=null
$.f9=null
$.ff=null
$.fX=null
$.eK=A.b([],A.aJ("p<f<A>?>"))
$.dh=A.C(u.N,A.aJ("cO"))})();(function lazyInitializers(){var t=hunkHelpers.lazyFinal
t($,"kH","ie",()=>A.fa("_$dart_dartClosure"))
t($,"kG","h_",()=>A.fa("_$dart_dartClosure_dartJSInterop"))
t($,"kY","ir",()=>A.b([new J.cR()],A.aJ("p<c7>")))
t($,"kM","ig",()=>A.aE(A.e9({
toString:function(){return"$receiver$"}})))
t($,"kN","ih",()=>A.aE(A.e9({$method$:null,
toString:function(){return"$receiver$"}})))
t($,"kO","ii",()=>A.aE(A.e9(null)))
t($,"kP","ij",()=>A.aE(function(){var $argumentsExpr$="$arguments$"
try{null.$method$($argumentsExpr$)}catch(s){return s.message}}()))
t($,"kS","im",()=>A.aE(A.e9(void 0)))
t($,"kT","io",()=>A.aE(function(){var $argumentsExpr$="$arguments$"
try{(void 0).$method$($argumentsExpr$)}catch(s){return s.message}}()))
t($,"kR","il",()=>A.aE(A.hx(null)))
t($,"kQ","ik",()=>A.aE(function(){try{null.$method$}catch(s){return s.message}}()))
t($,"kV","iq",()=>A.aE(A.hx(void 0)))
t($,"kU","ip",()=>A.aE(function(){try{(void 0).$method$}catch(s){return s.message}}()))
t($,"kX","fy",()=>A.i9(B.ae))
t($,"kL","h1",()=>{A.iX()
return $.e0})
t($,"kW","ac",()=>A.iV(0))
t($,"kK","h0",()=>new A.cJ(new WeakMap(),"geometry sparse LDLT symbolic pattern",A.aJ("cJ<bz>")))})();(function nativeSupport(){!function(){var t=function(a){var n={}
n[a]=1
return Object.keys(hunkHelpers.convertToFastObject(n))[0]}
v.getIsolateTag=function(a){return t("___dart_"+a+v.isolateTag)}
var s="___dart_isolate_tags_"
var r=Object[s]||(Object[s]=Object.create(null))
var q="_ZxYxX"
for(var p=0;;p++){var o=t(q+"_"+p+"_")
if(!(o in r)){r[o]=1
v.isolateTag=o
break}}v.dispatchPropertyName=v.getIsolateTag("dispatch_record")}()
hunkHelpers.setOrUpdateInterceptorsByTag({ArrayBuffer:A.bv,SharedArrayBuffer:A.bv,ArrayBufferView:A.c3,Float64Array:A.c1,Int32Array:A.c2})
hunkHelpers.setOrUpdateLeafTags({ArrayBuffer:true,SharedArrayBuffer:true,ArrayBufferView:false,Float64Array:true,Int32Array:true})
A.as.$nativeSuperclassTag="ArrayBufferView"
A.ch.$nativeSuperclassTag="ArrayBufferView"
A.ci.$nativeSuperclassTag="ArrayBufferView"
A.b3.$nativeSuperclassTag="ArrayBufferView"
A.cj.$nativeSuperclassTag="ArrayBufferView"
A.ck.$nativeSuperclassTag="ArrayBufferView"
A.b4.$nativeSuperclassTag="ArrayBufferView"})()
Function.prototype.$1=function(a){return this(a)}
Function.prototype.$2=function(a,b){return this(a,b)}
Function.prototype.$0=function(){return this()}
Function.prototype.$2$1=function(a){return this(a)}
Function.prototype.$3=function(a,b,c){return this(a,b,c)}
Function.prototype.$4=function(a,b,c,d){return this(a,b,c,d)}
Function.prototype.$1$2=function(a,b){return this(a,b)}
Function.prototype.$1$1=function(a){return this(a)}
convertAllToFastObject(w)
convertToFastObject($);(function(a){if(typeof document==="undefined"){a(null)
return}if(typeof document.currentScript!="undefined"){a(document.currentScript)
return}var t=document.scripts
function onLoad(b){for(var r=0;r<t.length;++r){t[r].removeEventListener("load",onLoad,false)}a(b.target)}for(var s=0;s<t.length;++s){t[s].addEventListener("load",onLoad,false)}})(function(a){v.currentScript=a
var t=A.kt
if(typeof dartMainRunner==="function"){dartMainRunner(t,[])}else{t([])}})})()