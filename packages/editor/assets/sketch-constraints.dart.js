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
if(a[b]!==t){A.kR(b)}a[b]=s}var r=a[b]
a[c]=function(){return r}
return r}}function makeConstList(a,b){if(b!=null)A.b(a,b)
a.$flags=7
return a}function convertToFastObject(a){function t(){}t.prototype=a
new t()
return a}function convertAllToFastObject(a){for(var t=0;t<a.length;++t){convertToFastObject(a[t])}}var y=0
function instanceTearOffGetter(a,b){var t=null
return a?function(c){if(t===null)t=A.h7(b)
return new t(c,this)}:function(){if(t===null)t=A.h7(b)
return new t(this,null)}}function staticTearOffGetter(a){var t=null
return function(){if(t===null)t=A.h7(a).prototype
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
hc(a,b,c,d){return{i:a,p:b,e:c,x:d}},
fn(a){var t,s,r,q,p,o=a[v.dispatchPropertyName]
if(o==null)if($.ha==null){A.kC()
o=a[v.dispatchPropertyName]}if(o!=null){t=o.p
if(!1===t)return o.i
if(!0===t)return a
s=Object.getPrototypeOf(a)
if(t===s)return o.i
if(o.e===s)throw A.d(A.hL("Return interceptor for "+A.m(t(a,o))))}r=a.constructor
if(r==null)q=null
else{p=$.eF
if(p==null)p=$.eF=v.getIsolateTag("_$dart_js")
q=r[p]}if(q!=null)return q
q=A.kH(a)
if(q!=null)return q
if(typeof a=="function")return B.a6
t=Object.getPrototypeOf(a)
if(t==null)return B.G
if(t===Object.prototype)return B.G
if(typeof r=="function"){p=$.eF
if(p==null)p=$.eF=v.getIsolateTag("_$dart_js")
Object.defineProperty(r,p,{value:B.z,enumerable:false,writable:true,configurable:true})
return B.z}return B.z},
hx(a,b){if(a<0||a>4294967295)throw A.d(A.aC(a,0,4294967295,"length",null))
return J.j4(new Array(a),b)},
hy(a,b){if(a<0)throw A.d(A.u("Length must be a non-negative integer: "+a,null))
return A.b(new Array(a),b.i("p<0>"))},
aL(a,b){if(a<0)throw A.d(A.u("Length must be a non-negative integer: "+a,null))
return A.b(new Array(a),b.i("p<0>"))},
j4(a,b){var t=A.b(a,b.i("p<0>"))
t.$flags=1
return t},
j5(a,b){var t=u.G
return J.iK(t.a(a),t.a(b))},
bh(a){if(typeof a=="number"){if(Math.floor(a)==a)return J.bn.prototype
return J.bX.prototype}if(typeof a=="string")return J.aM.prototype
if(a==null)return J.bW.prototype
if(typeof a=="boolean")return J.bV.prototype
if(Array.isArray(a))return J.p.prototype
if(typeof a!="object"){if(typeof a=="function")return J.aA.prototype
if(typeof a=="symbol")return J.bq.prototype
if(typeof a=="bigint")return J.bo.prototype
return a}if(a instanceof A.B)return a
return J.fn(a)},
cv(a){if(typeof a=="string")return J.aM.prototype
if(a==null)return a
if(Array.isArray(a))return J.p.prototype
if(typeof a!="object"){if(typeof a=="function")return J.aA.prototype
if(typeof a=="symbol")return J.bq.prototype
if(typeof a=="bigint")return J.bo.prototype
return a}if(a instanceof A.B)return a
return J.fn(a)},
a7(a){if(a==null)return a
if(Array.isArray(a))return J.p.prototype
if(typeof a!="object"){if(typeof a=="function")return J.aA.prototype
if(typeof a=="symbol")return J.bq.prototype
if(typeof a=="bigint")return J.bo.prototype
return a}if(a instanceof A.B)return a
return J.fn(a)},
kv(a){if(typeof a=="number"){if(Math.floor(a)==a)return J.bn.prototype
return J.bX.prototype}if(a==null)return a
if(!(a instanceof A.B))return J.aF.prototype
return a},
kw(a){if(typeof a=="number")return J.b1.prototype
if(a==null)return a
if(!(a instanceof A.B))return J.aF.prototype
return a},
h8(a){if(typeof a=="number")return J.b1.prototype
if(typeof a=="string")return J.aM.prototype
if(a==null)return a
if(!(a instanceof A.B))return J.aF.prototype
return a},
kx(a){if(typeof a=="string")return J.aM.prototype
if(a==null)return a
if(!(a instanceof A.B))return J.aF.prototype
return a},
ky(a){if(a==null)return a
if(typeof a!="object"){if(typeof a=="function")return J.aA.prototype
if(typeof a=="symbol")return J.bq.prototype
if(typeof a=="bigint")return J.bo.prototype
return a}if(a instanceof A.B)return a
return J.fn(a)},
iI(a,b){if(typeof a=="number"&&typeof b=="number")return a+b
return J.h8(a).k(a,b)},
I(a,b){if(a==null)return b==null
if(typeof a!="object")return b!=null&&a===b
return J.bh(a).S(a,b)},
dm(a,b){if(typeof a=="number"&&typeof b=="number")return a*b
return J.h8(a).j(a,b)},
dn(a,b){if(typeof a=="number"&&typeof b=="number")return a-b
return J.kw(a).p(a,b)},
c(a,b){if(typeof b==="number")if(Array.isArray(a)||typeof a=="string"||A.kG(a,a[v.dispatchPropertyName]))if(b>>>0===b&&b<a.length)return a[b]
return J.cv(a).h(a,b)},
a8(a,b,c){return J.a7(a).m(a,b,c)},
hg(a){if(typeof a==="number")return Math.abs(a)
return J.kv(a).bt(a)},
ag(a,b){return J.a7(a).q(a,b)},
iJ(a,b){return J.a7(a).B(a,b)},
iK(a,b){return J.h8(a).T(a,b)},
hh(a,b){return J.a7(a).K(a,b)},
iL(a,b,c,d){return J.ky(a).a1(a,b,c,d)},
hi(a,b,c,d){return J.a7(a).ac(a,b,c,d)},
ae(a){return J.bh(a).gE(a)},
hj(a){return J.cv(a).gH(a)},
iM(a){return J.a7(a).gbz(a)},
aw(a){return J.a7(a).gv(a)},
iN(a){return J.a7(a).gai(a)},
y(a){return J.cv(a).gu(a)},
iO(a){return J.bh(a).gR(a)},
fL(a,b){return J.a7(a).Y(a,b)},
iP(a,b){return J.a7(a).aS(a,b)},
iQ(a,b,c){return J.a7(a).ad(a,b,c)},
hk(a,b){return J.a7(a).b0(a,b)},
iR(a,b){return J.kx(a).a3(a,b)},
iS(a,b){return J.a7(a).I(a,b)},
aW(a){return J.bh(a).n(a)},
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
dR:function dR(a){this.$ti=a},
aX:function aX(a,b,c){var _=this
_.a=a
_.b=b
_.c=0
_.d=null
_.$ti=c},
b1:function b1(){},
bn:function bn(){},
bX:function bX(){},
aM:function aM(){}},A={fT:function fT(){},
hA(a){return new A.br("Field '"+a+"' has been assigned during initialization.")},
j7(a){return new A.br("Field '"+a+"' has not been initialized.")},
j6(a){return new A.br("Field '"+a+"' has already been initialized.")},
aS(a,b){a=a+b&536870911
a=a+((a&524287)<<10)&536870911
return a^a>>>6},
fY(a){a=a+((a&67108863)<<3)&536870911
a^=a>>>11
return a+((a&16383)<<15)&536870911},
dk(a,b,c){return a},
hb(a){var t,s
for(t=$.ac.length,s=0;s<t;++s)if(a===$.ac[s])return!0
return!1},
cb(a,b,c,d){A.e4(b,"start")
if(c!=null){A.e4(c,"end")
if(b>c)A.n(A.aC(b,0,c,"start",null))}return new A.ca(a,b,c,d.i("ca<0>"))},
j9(a,b,c,d){if(u.gw.b(a))return new A.bK(a,b,c.i("@<0>").D(d).i("bK<1,2>"))
return new A.b2(a,b,c.i("@<0>").D(d).i("b2<1,2>"))},
bU(){return new A.c9("No element")},
br:function br(a){this.a=a},
e5:function e5(){},
v:function v(){},
N:function N(){},
ca:function ca(a,b,c,d){var _=this
_.a=a
_.b=b
_.c=c
_.$ti=d},
ak:function ak(a,b,c){var _=this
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
a4:function a4(a,b,c){this.a=a
this.b=b
this.$ti=c},
am:function am(a,b,c){this.a=a
this.b=b
this.$ti=c},
b6:function b6(a,b,c){this.a=a
this.b=b
this.$ti=c},
bL:function bL(a){this.$ti=a},
bM:function bM(a){this.$ti=a},
ai:function ai(){},
fM(a,b,c){var t,s,r,q,p,o,n,m=A.k(a),l=A.bt(new A.a3(a,m.i("a3<1>")),!0,b),k=l.length,j=0
for(;;){if(!(j<k)){t=!0
break}s=l[j]
if(typeof s!="string"||"__proto__"===s){t=!1
break}++j}if(t){r={}
for(q=0,j=0;j<l.length;l.length===k||(0,A.j)(l),++j,q=p){s=l[j]
c.a(a.h(0,s))
p=q+1
r[s]=q}o=A.bt(new A.aj(a,m.i("aj<2>")),!0,c)
n=new A.aY(r,o,b.i("@<0>").D(c).i("aY<1,2>"))
n.$keys=l
return n}return new A.bH(A.j8(a,b,c),b.i("@<0>").D(c).i("bH<1,2>"))},
hr(){throw A.d(A.d4("Cannot modify constant Set"))},
iv(a){var t=v.mangledGlobalNames[a]
if(t!=null)return t
return"minified:"+a},
kG(a,b){var t
if(b!=null){t=b.x
if(t!=null)return t}return u.aU.b(a)},
m(a){var t
if(typeof a=="string")return a
if(typeof a=="number"){if(a!==0)return""+a}else if(!0===a)return"true"
else if(!1===a)return"false"
else if(a==null)return"null"
t=J.aW(a)
return t},
cW(a){var t,s=$.hG
if(s==null)s=$.hG=Symbol("identityHashCode")
t=a[s]
if(t==null){t=Math.random()*0x3fffffff|0
a[s]=t}return t},
jd(a,b){var t,s=/^\s*[+-]?((0x[a-f0-9]+)|(\d+)|([a-z0-9]+))\s*$/i.exec(a)
if(s==null)return null
if(3>=s.length)return A.a(s,3)
t=s[3]
if(t!=null)return parseInt(a,10)
if(s[2]!=null)return parseInt(a,16)
return null},
cX(a){var t,s,r,q
if(a instanceof A.B)return A.a6(A.Y(a),null)
t=J.bh(a)
if(t===B.a5||t===B.a7||u.ak.b(a)){s=B.B(a)
if(s!=="Object"&&s!=="")return s
r=a.constructor
if(typeof r=="function"){q=r.name
if(typeof q=="string"&&q!=="Object"&&q!=="")return q}}return A.a6(A.Y(a),null)},
hH(a){var t,s,r
if(a==null||typeof a=="number"||A.h5(a))return J.aW(a)
if(typeof a=="string")return JSON.stringify(a)
if(a instanceof A.a0)return a.n(0)
if(a instanceof A.aG)return a.bp(!0)
t=$.iH()
for(s=0;s<1;++s){r=t[s].cQ(a)
if(r!=null)return r}return"Instance of '"+A.cX(a)+"'"},
jb(){return Date.now()},
jc(){var t,s
if($.e2!==0)return
$.e2=1000
if(typeof window=="undefined")return
t=window
if(t==null)return
if(!!t.dartUseDateNowForTicks)return
s=t.performance
if(s==null)return
if(typeof s.now!="function")return
$.e2=1e6
$.e3=new A.e1(s)},
W(a){var t
if(a<=65535)return String.fromCharCode(a)
if(a<=1114111){t=a-65536
return String.fromCharCode((B.f.bl(t,10)|55296)>>>0,t&1023|56320)}throw A.d(A.aC(a,0,1114111,null,null))},
z(a){throw A.d(A.ik(a))},
a(a,b){if(a==null)J.y(a)
throw A.d(A.dl(a,b))},
dl(a,b){var t,s="index"
if(!A.ic(b))return new A.ap(!0,b,s,null)
t=A.t(J.y(a))
if(b<0||b>=t)return A.dQ(b,t,a,null,s)
return A.je(b,s)},
ks(a,b,c){if(a>c)return A.aC(a,0,c,"start",null)
if(b!=null)if(b<a||b>c)return A.aC(b,a,c,"end",null)
return new A.ap(!0,b,"end",null)},
ik(a){return new A.ap(!0,a,null,null)},
d(a){return A.K(a,new Error())},
K(a,b){var t
if(a==null)a=new A.cc()
b.dartException=a
t=A.kT
if("defineProperty" in Object){Object.defineProperty(b,"message",{get:t})
b.name=""}else b.toString=t
return b},
kT(){return J.aW(this.dartException)},
n(a,b){throw A.K(a,b==null?new Error():b)},
q(a,b,c){var t
if(b==null)b=0
if(c==null)c=0
t=Error()
A.n(A.jN(a,b,c),t)},
jN(a,b,c){var t,s,r,q,p,o,n,m,l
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
j(a){throw A.d(A.a1(a))},
aE(a){var t,s,r,q,p,o
a=A.kM(a.replace(String({}),"$receiver$"))
t=a.match(/\\\$[a-zA-Z]+\\\$/g)
if(t==null)t=A.b([],u.s)
s=t.indexOf("\\$arguments\\$")
r=t.indexOf("\\$argumentsExpr\\$")
q=t.indexOf("\\$expr\\$")
p=t.indexOf("\\$method\\$")
o=t.indexOf("\\$receiver\\$")
return new A.ea(a.replace(new RegExp("\\\\\\$arguments\\\\\\$","g"),"((?:x|[^x])*)").replace(new RegExp("\\\\\\$argumentsExpr\\\\\\$","g"),"((?:x|[^x])*)").replace(new RegExp("\\\\\\$expr\\\\\\$","g"),"((?:x|[^x])*)").replace(new RegExp("\\\\\\$method\\\\\\$","g"),"((?:x|[^x])*)").replace(new RegExp("\\\\\\$receiver\\\\\\$","g"),"((?:x|[^x])*)"),s,r,q,p,o)},
eb(a){return function($expr$){var $argumentsExpr$="$arguments$"
try{$expr$.$method$($argumentsExpr$)}catch(t){return t.message}}(a)},
hK(a){return function($expr$){try{$expr$.$method$}catch(t){return t.message}}(a)},
fU(a,b){var t=b==null,s=t?null:b.method
return new A.cS(a,s,t?null:b.receiver)},
cx(a){if(a==null)return new A.e0(a)
if(typeof a!=="object")return a
if("dartException" in a)return A.bj(a,a.dartException)
return A.km(a)},
bj(a,b){if(u.bU.b(b))if(b.$thrownJsError==null)b.$thrownJsError=a
return b},
km(a){var t,s,r,q,p,o,n,m,l,k,j,i,h
if(!("message" in a))return a
t=a.message
if("number" in a&&typeof a.number=="number"){s=a.number
r=s&65535
if((B.f.bl(s,16)&8191)===10)switch(r){case 438:return A.bj(a,A.fU(A.m(t)+" (Error "+r+")",null))
case 445:case 5007:A.m(t)
return A.bj(a,new A.c5())}}if(a instanceof TypeError){q=$.ix()
p=$.iy()
o=$.iz()
n=$.iA()
m=$.iD()
l=$.iE()
k=$.iC()
$.iB()
j=$.iG()
i=$.iF()
h=q.P(t)
if(h!=null)return A.bj(a,A.fU(A.G(t),h))
else{h=p.P(t)
if(h!=null){h.method="call"
return A.bj(a,A.fU(A.G(t),h))}else if(o.P(t)!=null||n.P(t)!=null||m.P(t)!=null||l.P(t)!=null||k.P(t)!=null||n.P(t)!=null||j.P(t)!=null||i.P(t)!=null){A.G(t)
return A.bj(a,new A.c5())}}return A.bj(a,new A.d3(typeof t=="string"?t:""))}if(a instanceof RangeError){if(typeof t=="string"&&t.indexOf("call stack")!==-1)return new A.c8()
t=function(b){try{return String(b)}catch(g){}return null}(a)
return A.bj(a,new A.ap(!1,null,null,typeof t=="string"?t.replace(/^RangeError:\s*/,""):t))}if(typeof InternalError=="function"&&a instanceof InternalError)if(typeof t=="string"&&t==="too much recursion")return new A.c8()
return a},
is(a){if(a==null)return J.ae(a)
if(typeof a=="object")return A.cW(a)
return J.ae(a)},
ku(a,b){var t,s,r,q=a.length
for(t=0;t<q;t=r){s=t+1
r=s+1
b.m(0,a[t],a[s])}return b},
jY(a,b,c,d,e,f){u.Z.a(a)
switch(A.t(b)){case 0:return a.$0()
case 1:return a.$1(c)
case 2:return a.$2(c,d)
case 3:return a.$3(c,d,e)
case 4:return a.$4(c,d,e,f)}throw A.d(new A.eE("Unsupported number of arguments for wrapped closure"))},
ko(a,b){var t=a.$identity
if(!!t)return t
t=A.kp(a,b)
a.$identity=t
return t},
kp(a,b){var t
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
return function(c,d,e){return function(f,g,h,i){return e(c,d,f,g,h,i)}}(a,b,A.jY)},
j_(a1){var t,s,r,q,p,o,n,m,l,k,j=a1.co,i=a1.iS,h=a1.iI,g=a1.nDA,f=a1.aI,e=a1.fs,d=a1.cs,c=e[0],b=d[0],a=j[c],a0=a1.fT
a0.toString
t=i?Object.create(new A.d0().constructor.prototype):Object.create(new A.bk(null,null).constructor.prototype)
t.$initialize=t.constructor
s=i?function static_tear_off(){this.$initialize()}:function tear_off(a2,a3){this.$initialize(a2,a3)}
t.constructor=s
s.prototype=t
t.$_name=c
t.$_target=a
r=!i
if(r)q=A.hp(c,a,h,g)
else{t.$static_name=c
q=a}t.$S=A.iW(a0,i,h)
t[b]=q
for(p=q,o=1;o<e.length;++o){n=e[o]
if(typeof n=="string"){m=j[n]
l=n
n=m}else l=""
k=d[o]
if(k!=null){if(r)n=A.hp(l,n,h,g)
t[k]=n}if(o===f)p=n}t.$C=p
t.$R=a1.rC
t.$D=a1.dV
return s},
iW(a,b,c){if(typeof a=="number")return a
if(typeof a=="string"){if(b)throw A.d("Cannot compute signature for static tearoff.")
return function(d,e){return function(){return e(this,d)}}(a,A.iU)}throw A.d("Error in functionType of tearoff")},
iX(a,b,c,d){var t=A.ho
switch(b?-1:a){case 0:return function(e,f){return function(){return f(this)[e]()}}(c,t)
case 1:return function(e,f){return function(g){return f(this)[e](g)}}(c,t)
case 2:return function(e,f){return function(g,h){return f(this)[e](g,h)}}(c,t)
case 3:return function(e,f){return function(g,h,i){return f(this)[e](g,h,i)}}(c,t)
case 4:return function(e,f){return function(g,h,i,j){return f(this)[e](g,h,i,j)}}(c,t)
case 5:return function(e,f){return function(g,h,i,j,k){return f(this)[e](g,h,i,j,k)}}(c,t)
default:return function(e,f){return function(){return e.apply(f(this),arguments)}}(d,t)}},
hp(a,b,c,d){if(c)return A.iZ(a,b,d)
return A.iX(b.length,d,a,b)},
iY(a,b,c,d){var t=A.ho,s=A.iV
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
iZ(a,b,c){var t,s
if($.hm==null)$.hm=A.hl("interceptor")
if($.hn==null)$.hn=A.hl("receiver")
t=b.length
s=A.iY(t,c,a,b)
return s},
h7(a){return A.j_(a)},
iU(a,b){return A.cs(v.typeUniverse,A.Y(a.a),b)},
ho(a){return a.a},
iV(a){return a.b},
hl(a){var t,s,r,q=new A.bk("receiver","interceptor"),p=Object.getOwnPropertyNames(q)
p.$flags=1
t=p
for(p=t.length,s=0;s<p;++s){r=t[s]
if(q[r]===a)return r}throw A.d(A.u("Field name "+a+" not found.",null))},
io(a){return v.getIsolateTag(a)},
kH(a){var t,s,r,q,p,o=A.G($.ip.$1(a)),n=$.fm[o]
if(n!=null){Object.defineProperty(a,v.dispatchPropertyName,{value:n,enumerable:false,writable:true,configurable:true})
return n.i}t=$.fr[o]
if(t!=null)return t
s=v.interceptorsByTag[o]
if(s==null){r=A.h1($.ij.$2(a,o))
if(r!=null){n=$.fm[r]
if(n!=null){Object.defineProperty(a,v.dispatchPropertyName,{value:n,enumerable:false,writable:true,configurable:true})
return n.i}t=$.fr[r]
if(t!=null)return t
s=v.interceptorsByTag[r]
o=r}}if(s==null)return null
t=s.prototype
q=o[0]
if(q==="!"){n=A.fu(t)
$.fm[o]=n
Object.defineProperty(a,v.dispatchPropertyName,{value:n,enumerable:false,writable:true,configurable:true})
return n.i}if(q==="~"){$.fr[o]=t
return t}if(q==="-"){p=A.fu(t)
Object.defineProperty(Object.getPrototypeOf(a),v.dispatchPropertyName,{value:p,enumerable:false,writable:true,configurable:true})
return p.i}if(q==="+")return A.it(a,t)
if(q==="*")throw A.d(A.hL(o))
if(v.leafTags[o]===true){p=A.fu(t)
Object.defineProperty(Object.getPrototypeOf(a),v.dispatchPropertyName,{value:p,enumerable:false,writable:true,configurable:true})
return p.i}else return A.it(a,t)},
it(a,b){var t=Object.getPrototypeOf(a)
Object.defineProperty(t,v.dispatchPropertyName,{value:J.hc(b,t,null,null),enumerable:false,writable:true,configurable:true})
return b},
fu(a){return J.hc(a,!1,null,!!a.$ibp)},
kJ(a,b,c){var t=b.prototype
if(v.leafTags[a]===true)return A.fu(t)
else return J.hc(t,c,null,null)},
kC(){if(!0===$.ha)return
$.ha=!0
A.kD()},
kD(){var t,s,r,q,p,o,n,m
$.fm=Object.create(null)
$.fr=Object.create(null)
A.kB()
t=v.interceptorsByTag
s=Object.getOwnPropertyNames(t)
if(typeof window!="undefined"){window
r=function(){}
for(q=0;q<s.length;++q){p=s[q]
o=$.iu.$1(p)
if(o!=null){n=A.kJ(p,t[p],o)
if(n!=null){Object.defineProperty(o,v.dispatchPropertyName,{value:n,enumerable:false,writable:true,configurable:true})
r.prototype=o}}}}for(q=0;q<s.length;++q){p=s[q]
if(/^[A-Za-z_]/.test(p)){m=t[p]
t["!"+p]=m
t["~"+p]=m
t["-"+p]=m
t["+"+p]=m
t["*"+p]=m}}},
kB(){var t,s,r,q,p,o,n=B.M()
n=A.bD(B.N,A.bD(B.O,A.bD(B.A,A.bD(B.A,A.bD(B.P,A.bD(B.Q,A.bD(B.R(B.B),n)))))))
if(typeof dartNativeDispatchHooksTransformer!="undefined"){t=dartNativeDispatchHooksTransformer
if(typeof t=="function")t=[t]
if(Array.isArray(t))for(s=0;s<t.length;++s){r=t[s]
if(typeof r=="function")n=r(n)||n}}q=n.getTag
p=n.getUnknownTag
o=n.prototypeForTag
$.ip=new A.fo(q)
$.ij=new A.fp(p)
$.iu=new A.fq(o)},
bD(a,b){return a(b)||b},
kr(a,b){var t=b.length,s=v.rttc[""+t+";"+a]
if(s==null)return null
if(t===0)return s
if(t===s.length)return s.apply(null,b)
return s(b)},
kM(a){if(/[[\]{}()*+?.\\^$|]/.test(a))return a.replace(/[[\]{}()*+?.\\^$|]/g,"\\$&")
return a},
bd:function bd(a,b){this.a=a
this.b=b},
be:function be(a,b,c){this.a=a
this.b=b
this.c=c},
bH:function bH(a,b){this.a=a
this.$ti=b},
bG:function bG(){},
dy:function dy(a,b,c){this.a=a
this.b=b
this.c=c},
aY:function aY(a,b,c){this.a=a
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
e1:function e1(a){this.a=a},
c7:function c7(){},
ea:function ea(a,b,c,d,e,f){var _=this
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
e0:function e0(a){this.a=a},
a0:function a0(){},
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
dS:function dS(a){this.a=a},
dW:function dW(a,b){this.a=a
this.b=b
this.c=null},
a3:function a3(a,b){this.a=a
this.$ti=b},
at:function at(a,b,c,d){var _=this
_.a=a
_.b=b
_.c=c
_.d=null
_.$ti=d},
aj:function aj(a,b){this.a=a
this.$ti=b},
S:function S(a,b,c,d){var _=this
_.a=a
_.b=b
_.c=c
_.d=null
_.$ti=d},
a2:function a2(a,b){this.a=a
this.$ti=b},
c_:function c_(a,b,c,d){var _=this
_.a=a
_.b=b
_.c=c
_.d=null
_.$ti=d},
fo:function fo(a){this.a=a},
fp:function fp(a){this.a=a},
fq:function fq(a){this.a=a},
aG:function aG(){},
bx:function bx(){},
by:function by(){},
V(a){var t,s
if(u.e.b(a))return a
t=A.T(a.length,null,!1,u.z)
for(s=0;s<a.length;++s)B.a.m(t,s,a[s])
return t},
ja(a){return new Float64Array(a)},
h2(a,b,c){if(a>>>0!==a||a>=c)throw A.d(A.dl(b,a))},
jL(a,b,c){var t
if(!(a>>>0!==a))t=b>>>0!==b||a>b||b>c
else t=!0
if(t)throw A.d(A.ks(a,b,c))
return b},
bv:function bv(){},
c3:function c3(){},
au:function au(){},
b3:function b3(){},
b4:function b4(){},
c1:function c1(){},
c2:function c2(){},
ch:function ch(){},
ci:function ci(){},
cj:function cj(){},
ck:function ck(){},
fX(a,b){var t=b.c
return t==null?b.c=A.cq(a,"hu",[b.x]):t},
hI(a){var t=a.w
if(t===6||t===7)return A.hI(a.x)
return t===11||t===12},
jf(a){return a.as},
aJ(a){return A.f7(v.typeUniverse,a,!1)},
kF(a,b){var t,s,r,q,p
if(a==null)return null
t=b.y
s=a.Q
if(s==null)s=a.Q=new Map()
r=b.as
q=s.get(r)
if(q!=null)return q
p=A.aV(v.typeUniverse,a.x,t,0)
s.set(r,p)
return p},
aV(a0,a1,a2,a3){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a=a1.w
switch(a){case 5:case 1:case 2:case 3:case 4:return a1
case 6:t=a1.x
s=A.aV(a0,t,a2,a3)
if(s===t)return a1
return A.hV(a0,s,!0)
case 7:t=a1.x
s=A.aV(a0,t,a2,a3)
if(s===t)return a1
return A.hU(a0,s,!0)
case 8:r=a1.y
q=A.bC(a0,r,a2,a3)
if(q===r)return a1
return A.cq(a0,a1.x,q)
case 9:p=a1.x
o=A.aV(a0,p,a2,a3)
n=a1.y
m=A.bC(a0,n,a2,a3)
if(o===p&&m===n)return a1
return A.h_(a0,o,m)
case 10:l=a1.x
k=a1.y
j=A.bC(a0,k,a2,a3)
if(j===k)return a1
return A.hW(a0,l,j)
case 11:i=a1.x
h=A.aV(a0,i,a2,a3)
g=a1.y
f=A.kj(a0,g,a2,a3)
if(h===i&&f===g)return a1
return A.hT(a0,h,f)
case 12:e=a1.y
a3+=e.length
d=A.bC(a0,e,a2,a3)
p=a1.x
o=A.aV(a0,p,a2,a3)
if(d===e&&o===p)return a1
return A.h0(a0,o,d,!0)
case 13:c=a1.x
if(c<a3)return a1
b=a2[c-a3]
if(b==null)return a1
return b
default:throw A.d(A.cA("Attempted to substitute unexpected RTI kind "+a))}},
bC(a,b,c,d){var t,s,r,q,p=b.length,o=A.f8(p)
for(t=!1,s=0;s<p;++s){r=b[s]
q=A.aV(a,r,c,d)
if(q!==r)t=!0
o[s]=q}return t?o:b},
kk(a,b,c,d){var t,s,r,q,p,o,n=b.length,m=A.f8(n)
for(t=!1,s=0;s<n;s+=3){r=b[s]
q=b[s+1]
p=b[s+2]
o=A.aV(a,p,c,d)
if(o!==p)t=!0
m.splice(s,3,r,q,o)}return t?m:b},
kj(a,b,c,d){var t,s=b.a,r=A.bC(a,s,c,d),q=b.b,p=A.bC(a,q,c,d),o=b.c,n=A.kk(a,o,c,d)
if(r===s&&p===q&&n===o)return b
t=new A.d8()
t.a=r
t.b=p
t.c=n
return t},
b(a,b){a[v.arrayRti]=b
return a},
fl(a){var t=a.$S
if(t!=null){if(typeof t=="number")return A.kA(t)
return a.$S()}return null},
kE(a,b){var t
if(A.hI(b))if(a instanceof A.a0){t=A.fl(a)
if(t!=null)return t}return A.Y(a)},
Y(a){if(a instanceof A.B)return A.k(a)
if(Array.isArray(a))return A.D(a)
return A.h4(J.bh(a))},
D(a){var t=a[v.arrayRti],s=u.b
if(t==null)return s
if(t.constructor!==s.constructor)return s
return t},
k(a){var t=a.$ti
return t!=null?t:A.h4(a)},
h4(a){var t=a.constructor,s=t.$ccache
if(s!=null)return s
return A.jW(a,t)},
jW(a,b){var t=a instanceof A.a0?Object.getPrototypeOf(Object.getPrototypeOf(a)).constructor:b,s=A.jB(v.typeUniverse,t.name)
b.$ccache=s
return s},
kA(a){var t,s=v.types,r=s[a]
if(typeof r=="string"){t=A.f7(v.typeUniverse,r,!1)
s[a]=t
return t}return r},
kz(a){return A.aI(A.k(a))},
h9(a){var t=A.fl(a)
return A.aI(t==null?A.Y(a):t)},
h6(a){var t
if(a instanceof A.aG)return A.kt(a.$r,a.aD())
t=a instanceof A.a0?A.fl(a):null
if(t!=null)return t
if(u.ci.b(a))return J.iO(a).a
if(Array.isArray(a))return A.D(a)
return A.Y(a)},
aI(a){var t=a.r
return t==null?a.r=new A.f6(a):t},
kt(a,b){var t,s,r=b,q=r.length
if(q===0)return u.bQ
if(0>=q)return A.a(r,0)
t=A.cs(v.typeUniverse,A.h6(r[0]),"@<0>")
for(s=1;s<q;++s){if(!(s<r.length))return A.a(r,s)
t=A.hX(v.typeUniverse,t,A.h6(r[s]))}return A.cs(v.typeUniverse,t,a)},
fJ(a){return A.aI(A.f7(v.typeUniverse,a,!1))},
jV(a){var t=this
t.b=A.ki(t)
return t.b(a)},
ki(a){var t,s,r,q,p
if(a===u.K)return A.k3
if(A.bi(a))return A.k7
t=a.w
if(t===6)return A.jT
if(t===1)return A.ie
if(t===7)return A.jZ
s=A.kf(a)
if(s!=null)return s
if(t===8){r=a.x
if(a.y.every(A.bi)){a.f="$i"+r
if(r==="f")return A.k1
if(a===u.m)return A.k0
return A.k6}}else if(t===10){q=A.kr(a.x,a.y)
p=q==null?A.ie:q
return p==null?A.i2(p):p}return A.jR},
kf(a){if(a.w===8){if(a===u.S)return A.ic
if(a===u.i||a===u.o)return A.k2
if(a===u.N)return A.k5
if(a===u.x)return A.h5}return null},
jU(a){var t=this,s=A.jQ
if(A.bi(t))s=A.jH
else if(t===u.K)s=A.i2
else if(A.bF(t)){s=A.jS
if(t===u.h6)s=A.i0
else if(t===u.dk)s=A.h1
else if(t===u.fQ)s=A.jD
else if(t===u.cg)s=A.i1
else if(t===u.I)s=A.jE
else if(t===u.an)s=A.jG}else if(t===u.S)s=A.t
else if(t===u.N)s=A.G
else if(t===u.x)s=A.i_
else if(t===u.o)s=A.J
else if(t===u.i)s=A.ao
else if(t===u.m)s=A.jF
t.a=s
return t.a(a)},
jR(a){var t=this
if(a==null)return A.bF(t)
return A.iq(v.typeUniverse,A.kE(a,t),t)},
jT(a){if(a==null)return!0
return this.x.b(a)},
k6(a){var t,s=this
if(a==null)return A.bF(s)
t=s.f
if(a instanceof A.B)return!!a[t]
return!!J.bh(a)[t]},
k1(a){var t,s=this
if(a==null)return A.bF(s)
if(typeof a!="object")return!1
if(Array.isArray(a))return!0
t=s.f
if(a instanceof A.B)return!!a[t]
return!!J.bh(a)[t]},
k0(a){var t=this
if(a==null)return!1
if(typeof a=="object"){if(a instanceof A.B)return!!a[t.f]
return!0}if(typeof a=="function")return!0
return!1},
id(a){if(typeof a=="object"){if(a instanceof A.B)return u.m.b(a)
return!0}if(typeof a=="function")return!0
return!1},
jQ(a){var t=this
if(a==null){if(A.bF(t))return a}else if(t.b(a))return a
throw A.K(A.i7(a,t),new Error())},
jS(a){var t=this
if(a==null||t.b(a))return a
throw A.K(A.i7(a,t),new Error())},
i7(a,b){return new A.bA("TypeError: "+A.hM(a,A.a6(b,null)))},
kn(a,b,c,d){if(A.iq(v.typeUniverse,a,b))return a
throw A.K(A.jt("The type argument '"+A.a6(a,null)+"' is not a subtype of the type variable bound '"+A.a6(b,null)+"' of type variable '"+c+"' in '"+d+"'."),new Error())},
hM(a,b){return A.cH(a)+": type '"+A.a6(A.h6(a),null)+"' is not a subtype of type '"+b+"'"},
jt(a){return new A.bA("TypeError: "+a)},
af(a,b){return new A.bA("TypeError: "+A.hM(a,b))},
jZ(a){var t=this
return t.x.b(a)||A.fX(v.typeUniverse,t).b(a)},
k3(a){return a!=null},
i2(a){if(a!=null)return a
throw A.K(A.af(a,"Object"),new Error())},
k7(a){return!0},
jH(a){return a},
ie(a){return!1},
h5(a){return!0===a||!1===a},
i_(a){if(!0===a)return!0
if(!1===a)return!1
throw A.K(A.af(a,"bool"),new Error())},
jD(a){if(!0===a)return!0
if(!1===a)return!1
if(a==null)return a
throw A.K(A.af(a,"bool?"),new Error())},
ao(a){if(typeof a=="number")return a
throw A.K(A.af(a,"double"),new Error())},
jE(a){if(typeof a=="number")return a
if(a==null)return a
throw A.K(A.af(a,"double?"),new Error())},
ic(a){return typeof a=="number"&&Math.floor(a)===a},
t(a){if(typeof a=="number"&&Math.floor(a)===a)return a
throw A.K(A.af(a,"int"),new Error())},
i0(a){if(typeof a=="number"&&Math.floor(a)===a)return a
if(a==null)return a
throw A.K(A.af(a,"int?"),new Error())},
k2(a){return typeof a=="number"},
J(a){if(typeof a=="number")return a
throw A.K(A.af(a,"num"),new Error())},
i1(a){if(typeof a=="number")return a
if(a==null)return a
throw A.K(A.af(a,"num?"),new Error())},
k5(a){return typeof a=="string"},
G(a){if(typeof a=="string")return a
throw A.K(A.af(a,"String"),new Error())},
h1(a){if(typeof a=="string")return a
if(a==null)return a
throw A.K(A.af(a,"String?"),new Error())},
jF(a){if(A.id(a))return a
throw A.K(A.af(a,"JSObject"),new Error())},
jG(a){if(a==null)return a
if(A.id(a))return a
throw A.K(A.af(a,"JSObject?"),new Error())},
ig(a,b){var t,s,r
for(t="",s="",r=0;r<a.length;++r,s=", ")t+=s+A.a6(a[r],b)
return t},
kd(a,b){var t,s,r,q,p,o,n=a.x,m=a.y
if(""===n)return"("+A.ig(m,b)+")"
t=m.length
s=n.split(",")
r=s.length-t
for(q="(",p="",o=0;o<t;++o,p=", "){q+=p
if(r===0)q+="{"
q+=A.a6(m[o],b)
if(r>=0)q+=" "+s[r];++r}return q+"})"},
i9(a2,a3,a4){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0=", ",a1=null
if(a4!=null){t=a4.length
if(a3==null)a3=A.b([],u.s)
else a1=a3.length
s=a3.length
for(r=t;r>0;--r)B.a.q(a3,"T"+(s+r))
for(q=u.X,p="<",o="",r=0;r<t;++r,o=a0){n=a3.length
m=n-1-r
if(!(m>=0))return A.a(a3,m)
p=p+o+a3[m]
l=a4[r]
k=l.w
if(!(k===2||k===3||k===4||k===5||l===q))p+=" extends "+A.a6(l,a3)}p+=">"}else p=""
q=a2.x
j=a2.y
i=j.a
h=i.length
g=j.b
f=g.length
e=j.c
d=e.length
c=A.a6(q,a3)
for(b="",a="",r=0;r<h;++r,a=a0)b+=a+A.a6(i[r],a3)
if(f>0){b+=a+"["
for(a="",r=0;r<f;++r,a=a0)b+=a+A.a6(g[r],a3)
b+="]"}if(d>0){b+=a+"{"
for(a="",r=0;r<d;r+=3,a=a0){b+=a
if(e[r+1])b+="required "
b+=A.a6(e[r+2],a3)+" "+e[r]}b+="}"}if(a1!=null){a3.toString
a3.length=a1}return p+"("+b+") => "+c},
a6(a,b){var t,s,r,q,p,o,n,m=a.w
if(m===5)return"erased"
if(m===2)return"dynamic"
if(m===3)return"void"
if(m===1)return"Never"
if(m===4)return"any"
if(m===6){t=a.x
s=A.a6(t,b)
r=t.w
return(r===11||r===12?"("+s+")":s)+"?"}if(m===7)return"FutureOr<"+A.a6(a.x,b)+">"
if(m===8){q=A.kl(a.x)
p=a.y
return p.length>0?q+("<"+A.ig(p,b)+">"):q}if(m===10)return A.kd(a,b)
if(m===11)return A.i9(a,b,null)
if(m===12)return A.i9(a.x,b,a.y)
if(m===13){o=a.x
n=b.length
o=n-1-o
if(!(o>=0&&o<n))return A.a(b,o)
return b[o]}return"?"},
kl(a){var t=v.mangledGlobalNames[a]
if(t!=null)return t
return"minified:"+a},
jC(a,b){var t=a.tR[b]
while(typeof t=="string")t=a.tR[t]
return t},
jB(a,b){var t,s,r,q,p,o=a.eT,n=o[b]
if(n==null)return A.f7(a,b,!1)
else if(typeof n=="number"){t=n
s=A.cr(a,5,"#")
r=A.f8(t)
for(q=0;q<t;++q)r[q]=s
p=A.cq(a,b,r)
o[b]=p
return p}else return n},
jA(a,b){return A.hY(a.tR,b)},
jz(a,b){return A.hY(a.eT,b)},
f7(a,b,c){var t,s=a.eC,r=s.get(b)
if(r!=null)return r
t=A.hQ(A.hO(a,null,b,!1))
s.set(b,t)
return t},
cs(a,b,c){var t,s,r=b.z
if(r==null)r=b.z=new Map()
t=r.get(c)
if(t!=null)return t
s=A.hQ(A.hO(a,b,c,!0))
r.set(c,s)
return s},
hX(a,b,c){var t,s,r,q=b.Q
if(q==null)q=b.Q=new Map()
t=c.as
s=q.get(t)
if(s!=null)return s
r=A.h_(a,b,c.w===9?c.y:[c])
q.set(t,r)
return r},
aU(a,b){b.a=A.jU
b.b=A.jV
return b},
cr(a,b,c){var t,s,r=a.eC.get(c)
if(r!=null)return r
t=new A.al(null,null)
t.w=b
t.as=c
s=A.aU(a,t)
a.eC.set(c,s)
return s},
hV(a,b,c){var t,s=b.as+"?",r=a.eC.get(s)
if(r!=null)return r
t=A.jx(a,b,s,c)
a.eC.set(s,t)
return t},
jx(a,b,c,d){var t,s,r
if(d){t=b.w
s=!0
if(!A.bi(b))if(!(b===u.a||b===u.T))if(t!==6)s=t===7&&A.bF(b.x)
if(s)return b
else if(t===1)return u.a}r=new A.al(null,null)
r.w=6
r.x=b
r.as=c
return A.aU(a,r)},
hU(a,b,c){var t,s=b.as+"/",r=a.eC.get(s)
if(r!=null)return r
t=A.jv(a,b,s,c)
a.eC.set(s,t)
return t},
jv(a,b,c,d){var t,s
if(d){t=b.w
if(A.bi(b)||b===u.K)return b
else if(t===1)return A.cq(a,"hu",[b])
else if(b===u.a||b===u.T)return u.eH}s=new A.al(null,null)
s.w=7
s.x=b
s.as=c
return A.aU(a,s)},
jy(a,b){var t,s,r=""+b+"^",q=a.eC.get(r)
if(q!=null)return q
t=new A.al(null,null)
t.w=13
t.x=b
t.as=r
s=A.aU(a,t)
a.eC.set(r,s)
return s},
cp(a){var t,s,r,q=a.length
for(t="",s="",r=0;r<q;++r,s=",")t+=s+a[r].as
return t},
ju(a){var t,s,r,q,p,o=a.length
for(t="",s="",r=0;r<o;r+=3,s=","){q=a[r]
p=a[r+1]?"!":":"
t+=s+q+p+a[r+2].as}return t},
cq(a,b,c){var t,s,r,q=b
if(c.length>0)q+="<"+A.cp(c)+">"
t=a.eC.get(q)
if(t!=null)return t
s=new A.al(null,null)
s.w=8
s.x=b
s.y=c
if(c.length>0)s.c=c[0]
s.as=q
r=A.aU(a,s)
a.eC.set(q,r)
return r},
h_(a,b,c){var t,s,r,q,p,o
if(b.w===9){t=b.x
s=b.y.concat(c)}else{s=c
t=b}r=t.as+(";<"+A.cp(s)+">")
q=a.eC.get(r)
if(q!=null)return q
p=new A.al(null,null)
p.w=9
p.x=t
p.y=s
p.as=r
o=A.aU(a,p)
a.eC.set(r,o)
return o},
hW(a,b,c){var t,s,r="+"+(b+"("+A.cp(c)+")"),q=a.eC.get(r)
if(q!=null)return q
t=new A.al(null,null)
t.w=10
t.x=b
t.y=c
t.as=r
s=A.aU(a,t)
a.eC.set(r,s)
return s},
hT(a,b,c){var t,s,r,q,p,o=b.as,n=c.a,m=n.length,l=c.b,k=l.length,j=c.c,i=j.length,h="("+A.cp(n)
if(k>0){t=m>0?",":""
h+=t+"["+A.cp(l)+"]"}if(i>0){t=m>0?",":""
h+=t+"{"+A.ju(j)+"}"}s=o+(h+")")
r=a.eC.get(s)
if(r!=null)return r
q=new A.al(null,null)
q.w=11
q.x=b
q.y=c
q.as=s
p=A.aU(a,q)
a.eC.set(s,p)
return p},
h0(a,b,c,d){var t,s=b.as+("<"+A.cp(c)+">"),r=a.eC.get(s)
if(r!=null)return r
t=A.jw(a,b,c,s,d)
a.eC.set(s,t)
return t},
jw(a,b,c,d,e){var t,s,r,q,p,o,n,m
if(e){t=c.length
s=A.f8(t)
for(r=0,q=0;q<t;++q){p=c[q]
if(p.w===1){s[q]=p;++r}}if(r>0){o=A.aV(a,b,s,0)
n=A.bC(a,c,s,0)
return A.h0(a,o,n,c!==n)}}m=new A.al(null,null)
m.w=12
m.x=b
m.y=c
m.as=d
return A.aU(a,m)},
hO(a,b,c,d){return{u:a,e:b,r:c,s:[],p:0,n:d}},
hQ(a){var t,s,r,q,p,o,n,m=a.r,l=a.s
for(t=m.length,s=0;s<t;){r=m.charCodeAt(s)
if(r>=48&&r<=57)s=A.jn(s+1,r,m,l)
else if((((r|32)>>>0)-97&65535)<26||r===95||r===36||r===124)s=A.hP(a,s,m,l,!1)
else if(r===46)s=A.hP(a,s,m,l,!0)
else{++s
switch(r){case 44:break
case 58:l.push(!1)
break
case 33:l.push(!0)
break
case 59:l.push(A.bc(a.u,a.e,l.pop()))
break
case 94:l.push(A.jy(a.u,l.pop()))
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
case 62:A.jp(a,l)
break
case 38:A.jo(a,l)
break
case 63:q=a.u
l.push(A.hV(q,A.bc(q,a.e,l.pop()),a.n))
break
case 47:q=a.u
l.push(A.hU(q,A.bc(q,a.e,l.pop()),a.n))
break
case 40:l.push(-3)
l.push(a.p)
a.p=l.length
break
case 41:A.jm(a,l)
break
case 91:l.push(a.p)
a.p=l.length
break
case 93:p=l.splice(a.p)
A.hR(a.u,a.e,p)
a.p=l.pop()
l.push(p)
l.push(-1)
break
case 123:l.push(a.p)
a.p=l.length
break
case 125:p=l.splice(a.p)
A.jr(a.u,a.e,p)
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
jn(a,b,c,d){var t,s,r=b-48
for(t=c.length;a<t;++a){s=c.charCodeAt(a)
if(!(s>=48&&s<=57))break
r=r*10+(s-48)}d.push(r)
return a},
hP(a,b,c,d,e){var t,s,r,q,p,o,n=b+1
for(t=c.length;n<t;++n){s=c.charCodeAt(n)
if(s===46){if(e)break
e=!0}else{if(!((((s|32)>>>0)-97&65535)<26||s===95||s===36||s===124))r=s>=48&&s<=57
else r=!0
if(!r)break}}q=c.substring(b,n)
if(e){t=a.u
p=a.e
if(p.w===9)p=p.x
o=A.jC(t,p.x)[q]
if(o==null)A.n('No "'+q+'" in "'+A.jf(p)+'"')
d.push(A.cs(t,p,o))}else d.push(q)
return n},
jp(a,b){var t,s=a.u,r=A.hN(a,b),q=b.pop()
if(typeof q=="string")b.push(A.cq(s,q,r))
else{t=A.bc(s,a.e,q)
switch(t.w){case 11:b.push(A.h0(s,t,r,a.n))
break
default:b.push(A.h_(s,t,r))
break}}},
jm(a,b){var t,s,r,q=a.u,p=b.pop(),o=null,n=null
if(typeof p=="number")switch(p){case-1:o=b.pop()
break
case-2:n=b.pop()
break
default:b.push(p)
break}else b.push(p)
t=A.hN(a,b)
p=b.pop()
switch(p){case-3:p=b.pop()
if(o==null)o=q.sEA
if(n==null)n=q.sEA
s=A.bc(q,a.e,p)
r=new A.d8()
r.a=t
r.b=o
r.c=n
b.push(A.hT(q,s,r))
return
case-4:b.push(A.hW(q,b.pop(),t))
return
default:throw A.d(A.cA("Unexpected state under `()`: "+A.m(p)))}},
jo(a,b){var t=b.pop()
if(0===t){b.push(A.cr(a.u,1,"0&"))
return}if(1===t){b.push(A.cr(a.u,4,"1&"))
return}throw A.d(A.cA("Unexpected extended operation "+A.m(t)))},
hN(a,b){var t=b.splice(a.p)
A.hR(a.u,a.e,t)
a.p=b.pop()
return t},
bc(a,b,c){if(typeof c=="string")return A.cq(a,c,a.sEA)
else if(typeof c=="number"){b.toString
return A.jq(a,b,c)}else return c},
hR(a,b,c){var t,s=c.length
for(t=0;t<s;++t)c[t]=A.bc(a,b,c[t])},
jr(a,b,c){var t,s=c.length
for(t=2;t<s;t+=3)c[t]=A.bc(a,b,c[t])},
jq(a,b,c){var t,s,r=b.w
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
throw A.d(A.cA("Bad index "+c+" for "+b.n(0)))},
iq(a,b,c){var t,s=b.d
if(s==null)s=b.d=new Map()
t=s.get(c)
if(t==null){t=A.P(a,b,null,c,null)
s.set(c,t)}return t},
P(a,b,c,d,e){var t,s,r,q,p,o,n,m,l,k,j
if(b===d)return!0
if(A.bi(d))return!0
t=b.w
if(t===4)return!0
if(A.bi(b))return!1
if(b.w===1)return!0
s=t===13
if(s)if(A.P(a,c[b.x],c,d,e))return!0
r=d.w
q=u.a
if(b===q||b===u.T){if(r===7)return A.P(a,b,c,d.x,e)
return d===q||d===u.T||r===6}if(d===u.K){if(t===7)return A.P(a,b.x,c,d,e)
return t!==6}if(t===7){if(!A.P(a,b.x,c,d,e))return!1
return A.P(a,A.fX(a,b),c,d,e)}if(t===6)return A.P(a,q,c,d,e)&&A.P(a,b.x,c,d,e)
if(r===7){if(A.P(a,b,c,d.x,e))return!0
return A.P(a,b,c,A.fX(a,d),e)}if(r===6)return A.P(a,b,c,q,e)||A.P(a,b,c,d.x,e)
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
if(!A.P(a,k,c,j,e)||!A.P(a,j,e,k,c))return!1}return A.ib(a,b.x,c,d.x,e)}if(r===11){if(b===u.R)return!0
if(q)return!1
return A.ib(a,b,c,d,e)}if(t===8){if(r!==8)return!1
return A.k_(a,b,c,d,e)}if(p&&r===10)return A.k4(a,b,c,d,e)
return!1},
ib(a2,a3,a4,a5,a6){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1
if(!A.P(a2,a3.x,a4,a5.x,a6))return!1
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
if(!A.P(a2,q[i],a6,h,a4))return!1}for(i=0;i<n;++i){h=m[i]
if(!A.P(a2,q[p+i],a6,h,a4))return!1}for(i=0;i<j;++i){h=m[n+i]
if(!A.P(a2,l[i],a6,h,a4))return!1}g=t.c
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
if(!A.P(a2,f[b+2],a6,h,a4))return!1
break}}while(c<e){if(g[c+1])return!1
c+=3}return!0},
k_(a,b,c,d,e){var t,s,r,q,p,o=b.x,n=d.x
while(o!==n){t=a.tR[o]
if(t==null)return!1
if(typeof t=="string"){o=t
continue}s=t[n]
if(s==null)return!1
r=s.length
q=r>0?new Array(r):v.typeUniverse.sEA
for(p=0;p<r;++p)q[p]=A.cs(a,b,s[p])
return A.hZ(a,q,null,c,d.y,e)}return A.hZ(a,b.y,null,c,d.y,e)},
hZ(a,b,c,d,e,f){var t,s=b.length
for(t=0;t<s;++t)if(!A.P(a,b[t],d,e[t],f))return!1
return!0},
k4(a,b,c,d,e){var t,s=b.y,r=d.y,q=s.length
if(q!==r.length)return!1
if(b.x!==d.x)return!1
for(t=0;t<q;++t)if(!A.P(a,s[t],c,r[t],e))return!1
return!0},
bF(a){var t=a.w,s=!0
if(!(a===u.a||a===u.T))if(!A.bi(a))if(t!==6)s=t===7&&A.bF(a.x)
return s},
bi(a){var t=a.w
return t===2||t===3||t===4||t===5||a===u.X},
hY(a,b){var t,s,r=Object.keys(b),q=r.length
for(t=0;t<q;++t){s=r[t]
a[s]=b[s]}},
f8(a){return a>0?new Array(a):v.typeUniverse.sEA},
al:function al(a,b){var _=this
_.a=a
_.b=b
_.r=_.f=_.d=_.c=null
_.w=0
_.as=_.Q=_.z=_.y=_.x=null},
d8:function d8(){this.c=this.b=this.a=null},
f6:function f6(a){this.a=a},
d7:function d7(){},
bA:function bA(a){this.a=a},
hS(a,b,c){return 0},
bg:function bg(a,b){var _=this
_.a=a
_.e=_.d=_.c=_.b=null
_.$ti=b},
av:function av(a,b){this.a=a
this.$ti=b},
hC(a,b){return new A.aB(a.i("@<0>").D(b).i("aB<1,2>"))},
aO(a,b,c){return b.i("@<0>").D(c).i("hB<1,2>").a(A.ku(a,new A.aB(b.i("@<0>").D(c).i("aB<1,2>"))))},
A(a,b){return new A.aB(a.i("@<0>").D(b).i("aB<1,2>"))},
hE(a){return new A.ba(a.i("ba<0>"))},
bs(a){return new A.ba(a.i("ba<0>"))},
fZ(){var t=Object.create(null)
t["<non-identifier-key>"]=t
delete t["<non-identifier-key>"]
return t},
jl(a,b,c){var t=new A.bb(a,b,c.i("bb<0>"))
t.c=a.e
return t},
j2(a,b){var t=J.aw(a.a)
if(new A.b6(t,a.b,a.$ti.i("b6<1>")).l())return t.gt()
return null},
j8(a,b,c){var t=A.hC(b,c)
a.G(0,new A.dX(t,b,c))
return t},
hD(a,b,c){var t=A.hC(b,c)
t.B(0,a)
return t},
aP(a,b){var t,s=A.hE(b)
for(t=J.aw(a);t.l();)s.q(0,b.a(t.gt()))
return s},
dZ(a){var t,s
if(A.hb(a))return"{...}"
t=new A.bw("")
try{s={}
B.a.q($.ac,a)
t.a+="{"
s.a=!0
a.G(0,new A.e_(s,t))
t.a+="}"}finally{if(0>=$.ac.length)return A.a($.ac,-1)
$.ac.pop()}s=t.a
return s.charCodeAt(0)==0?s:s},
ba:function ba(a){var _=this
_.a=0
_.f=_.e=_.d=_.c=_.b=null
_.r=0
_.$ti=a},
db:function db(a){this.a=a
this.c=this.b=null},
bb:function bb(a,b,c){var _=this
_.a=a
_.b=b
_.d=_.c=null
_.$ti=c},
dX:function dX(a,b,c){this.a=a
this.b=b
this.c=c},
H:function H(){},
F:function F(){},
dY:function dY(a){this.a=a},
e_:function e_(a,b){this.a=a
this.b=b},
ct:function ct(){},
bu:function bu(){},
cd:function cd(){},
aR:function aR(){},
cm:function cm(){},
bB:function bB(){},
kc(a,b){var t,s,r,q=null
try{q=JSON.parse(a)}catch(s){t=A.cx(s)
r=A.fO(String(t))
throw A.d(r)}r=A.fa(q)
return r},
fa(a){var t
if(a==null)return null
if(typeof a!="object")return a
if(!Array.isArray(a))return new A.d9(a,Object.create(null))
for(t=0;t<a.length;++t)a[t]=A.fa(a[t])
return a},
hz(a,b,c){return new A.bZ(a,b)},
jM(a){return a.cW()},
jj(a,b){return new A.eG(a,[],A.kq())},
jk(a,b,c){var t,s=new A.bw(""),r=A.jj(s,b)
r.al(a)
t=s.a
return t.charCodeAt(0)==0?t:t},
d9:function d9(a,b){this.a=a
this.b=b
this.c=null},
da:function da(a){this.a=a},
cD:function cD(){},
cF:function cF(){},
bZ:function bZ(a,b){this.a=a
this.b=b},
cT:function cT(a,b){this.a=a
this.b=b},
dT:function dT(){},
dV:function dV(a){this.b=a},
dU:function dU(a){this.a=a},
eH:function eH(){},
eI:function eI(a,b){this.a=a
this.b=b},
eG:function eG(a,b,c){this.c=a
this.a=b
this.b=c},
j0(a){var t=!0
if(typeof a!="number")t=typeof a=="string"
if(t)A.ht(a)},
ht(a){throw A.d(A.iT(a,"object","Expandos are not allowed on strings, numbers, bools, records or null"))},
T(a,b,c,d){var t,s=c?J.hy(a,d):J.hx(a,d)
if(a!==0&&b!=null)for(t=0;t<s.length;++t)s[t]=b
return s},
bt(a,b,c){var t,s=A.b([],c.i("p<0>"))
for(t=J.aw(a);t.l();)B.a.q(s,c.a(t.gt()))
if(b)return s
s.$flags=1
return s},
O(a,b){var t,s
if(Array.isArray(a))return A.b(a.slice(0),b.i("p<0>"))
t=A.b([],b.i("p<0>"))
for(s=J.aw(a);s.l();)B.a.q(t,s.gt())
return t},
x(a,b){var t=A.bt(a,!1,b)
t.$flags=3
return t},
hJ(a,b,c){var t=J.aw(b)
if(!t.l())return a
if(c.length===0){do a+=A.m(t.gt())
while(t.l())}else{a+=A.m(t.gt())
while(t.l())a=a+c+A.m(t.gt())}return a},
fN(a,b){return new A.aZ(a+1000*b)},
cH(a){if(typeof a=="number"||A.h5(a)||a==null)return J.aW(a)
if(typeof a=="string")return JSON.stringify(a)
return A.hH(a)},
cA(a){return new A.cz(a)},
u(a,b){return new A.ap(!1,null,b,a)},
iT(a,b,c){return new A.ap(!0,a,b,c)},
je(a,b){return new A.c6(null,null,!0,a,b,"Value not in range")},
aC(a,b,c,d,e){return new A.c6(b,c,!0,a,d,"Invalid value")},
fW(a,b,c){if(0>a||a>c)throw A.d(A.aC(a,0,c,"start",null))
if(b!=null){if(a>b||b>c)throw A.d(A.aC(b,a,c,"end",null))
return b}return c},
e4(a,b){if(a<0)throw A.d(A.aC(a,0,null,b,null))
return a},
dQ(a,b,c,d,e){return new A.bT(b,!0,a,e,"Index out of range")},
d4(a){return new A.ce(a)},
hL(a){return new A.d2(a)},
aD(a){return new A.c9(a)},
a1(a){return new A.cE(a)},
fO(a){return new A.cK(a)},
hw(a,b){if(a<=0)return new A.bL(b.i("bL<0>"))
if(!b.i("0(e)").b(A.il()))throw A.d(A.u("Generator must be supplied or element type must allow integers","generator"))
return new A.cf(a,A.il(),b.i("cf<0>"))},
j3(a,b,c){var t,s
if(A.hb(a)){if(b==="("&&c===")")return"(...)"
return b+"..."+c}t=A.b([],u.s)
B.a.q($.ac,a)
try{A.k8(a,t)}finally{if(0>=$.ac.length)return A.a($.ac,-1)
$.ac.pop()}s=A.hJ(b,u.hf.a(t),", ")+c
return s.charCodeAt(0)==0?s:s},
fS(a,b,c){var t,s
if(A.hb(a))return b+"..."+c
t=new A.bw(b)
B.a.q($.ac,a)
try{s=t
s.a=A.hJ(s.a,a,", ")}finally{if(0>=$.ac.length)return A.a($.ac,-1)
$.ac.pop()}t.a+=c
s=t.a
return s.charCodeAt(0)==0?s:s},
ji(a){return A.t(a)},
k8(a,b){var t,s,r,q,p,o,n,m=a.gv(a),l=0,k=0
for(;;){if(!(l<80||k<3))break
if(!m.l())return
t=A.m(m.gt())
B.a.q(b,t)
l+=t.length+2;++k}if(!m.l()){if(k<=5)return
if(0>=b.length)return A.a(b,-1)
s=b.pop()
if(0>=b.length)return A.a(b,-1)
r=b.pop()}else{q=m.gt();++k
if(!m.l()){if(k<=4){B.a.q(b,A.m(q))
return}s=A.m(q)
if(0>=b.length)return A.a(b,-1)
r=b.pop()
l+=s.length+2}else{p=m.gt();++k
for(;m.l();q=p,p=o){o=m.gt();++k
if(k>100){for(;;){if(!(l>75&&k>3))break
if(0>=b.length)return A.a(b,-1)
l-=b.pop().length+2;--k}B.a.q(b,"...")
return}}r=A.m(q)
s=A.m(p)
l+=s.length+r.length+4}}if(k>b.length+2){l+=5
n="..."}else n=null
for(;;){if(!(l>80&&b.length>3))break
if(0>=b.length)return A.a(b,-1)
l-=b.pop().length+2
if(n==null){l+=5
n="..."}}if(n!=null)B.a.q(b,n)
B.a.q(b,r)
B.a.q(b,s)},
fV(a,b,c,d){var t
if(B.p===c){t=J.ae(a)
b=J.ae(b)
return A.fY(A.aS(A.aS($.fK(),t),b))}if(B.p===d){t=J.ae(a)
b=J.ae(b)
c=J.ae(c)
return A.fY(A.aS(A.aS(A.aS($.fK(),t),b),c))}t=J.ae(a)
b=J.ae(b)
c=J.ae(c)
d=J.ae(d)
d=A.fY(A.aS(A.aS(A.aS(A.aS($.fK(),t),b),c),d))
return d},
aZ:function aZ(a){this.a=a},
eD:function eD(){},
E:function E(){},
cz:function cz(a){this.a=a},
cc:function cc(){},
ap:function ap(a,b,c,d){var _=this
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
eE:function eE(a){this.a=a},
cK:function cK(a){this.a=a},
h:function h(){},
cf:function cf(a,b,c){this.a=a
this.b=b
this.$ti=c},
w:function w(a,b,c){this.a=a
this.b=b
this.$ti=c},
c4:function c4(){},
B:function B(){},
e9:function e9(){this.b=this.a=0},
bw:function bw(a){this.a=a},
cJ:function cJ(a,b,c){this.a=a
this.b=b
this.$ti=c},
a9(a){var t,s,r,q,p,o,n,m,l,k,j,i,h=A.hs(a),g=h.a,f=h.b,e=h.c
if(g===0){if(e===0)t=$.ad()
else t=new Float64Array(e)
return new A.o(0,t)}if(e===0)s=$.ad()
else s=new Float64Array(e)
for(t=a.length,r=s.length,q=s.$flags|0,p=0;p<t;++p){o=a[p]
n=o.a/g/f
for(m=o.b,l=m.length,k=0;k<e;++k){if(!(k<r))return A.a(s,k)
j=s[k]
if(!(k<l))return A.a(m,k)
i=m[k]
q&2&&A.q(s)
s[k]=j+n*i}}return new A.o(g*f,s)},
L(a){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f=A.hs(a),e=f.a,d=f.b,c=f.c
if(e===0)throw A.d(A.aD("A zero vector has no direction."))
t=u.n
s=A.b([],t)
for(r=a.length,q=0;p=a.length,q<p;a.length===r||(0,A.j)(a),++q)s.push(a[q].a/e/d)
r=c===0
if(r)o=$.ad()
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
if(r)l=$.ad()
else{l=A.b([],t)
for(j=0;j<c;++j){if(!(k<a.length))return A.a(a,k)
i=a[k].b
if(!(j<i.length))return A.a(i,j)
i=i[j]
if(!(k<s.length))return A.a(s,k)
h=s[k]
if(!(j<n))return A.a(o,j)
l.push((i-h*o[j])/d/e)}l=new Float64Array(A.V(l))}p.push(new A.o(m,l))}return p},
hs(a){var t,s,r,q,p,o,n,m
if(a.length===0)return B.ab
t=B.a.gaN(a).b.length
for(s=a.length,r=0,q=0;q<s;++q){p=a[q]
if(p.b.length!==t)throw A.d(A.u("Dual components need one local dimension.",null))
o=p.a
if(!isFinite(o))throw A.d(A.aD("A geometric vector must have finite coordinates."))
r=Math.max(r,Math.abs(o))}if(r===0)return new A.be(0,0,t)
for(n=0,q=0;q<s;++q){m=a[q].a/r
n+=m*m}return new A.be(r,Math.sqrt(n),t)},
o:function o(a,b){this.a=a
this.b=b},
X(a){var t,s,r,q,p,o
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
di(a,b,c,d,e,f){var t,s,r,q,p,o,n,m,l,k,j,i
if(f!=null)return A.ka(a,b,c,d,e,f)
t=a.a
s=new Float64Array(t)
r=a.b
q=new Float64Array(r)
p=new Float64Array(r)
a.a2(e,s)
for(o=b.length,n=0;n<t;++n){m=s[n]
if(!(n<o))return A.a(b,n)
l=b[n]
if(!(n<t))return A.a(s,n)
s[n]=m+l}a.Z(s,q)
a.Z(b,p)
for(t=c.length,o=e.length,k=0;k<r;++k){m=q[k]
if(!(k<t))return A.a(c,k)
l=c[k]
if(!(k<o))return A.a(e,k)
j=e[k]
if(!(k<r))return A.a(q,k)
q[k]=m+d*l*j}i=A.X(p)
return i===0?A.X(q):A.X(q)/i},
ka(a3,a4,a5,a6,a7,a8){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b=a3.a,a=new Float64Array(b),a0=a3.b,a1=new Float64Array(a0),a2=new Float64Array(a0)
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
a1[e]=t+a6*s*r}d=A.X(a2)
c=A.X(a1)
if(!isFinite(d)||!isFinite(c))return 1/0
return d===0?c:c/d},
kL(b9,c0,c1,c2,c3,c4,c5){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1,a2,a3,a4,a5,a6,a7,a8,a9,b0,b1,b2,b3,b4,b5,b6=b9.a,b7=b9.b,b8=c0.length
if(b8!==b7||c4<=0||!isFinite(c4))throw A.d(A.u("Invalid nullspace projection arguments.",null))
if(b6===0||b7===0)return new A.b0(B.e,new Float64Array(A.V(c0)))
t=b9.e
s=A.X(t)*A.X(c0)
if(!isFinite(s))return new A.b0(B.c,new Float64Array(b7))
r=new A.fv(b6,b9,s,c4)
q=c5.$0()
if(q==null?!1:q)return r.$3(new Float64Array(A.V(c0)),0,B.m)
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
p[h]=g+f}}e=A.h3(p,b7,b6,null,c4,c5,c3)
b8=e.c
if(b8||e.e||!e.d){t=new Float64Array(A.V(c0))
if(b8)b8=B.m
else b8=e.e?B.l:B.c
return r.$3(t,e.a,b8)}d=new Float64Array(A.V(c0))
c=new A.fw(d,b7,p,b6)
for(b8=e.a,j=0;j<b8;++j)c.$1(j)
B.d.a1(d,0,b8,0)
for(j=b8-1;j>=0;--j)c.$1(j)
return r.$4(d,b8,B.e,b8)}b=new Float64Array(b6)
b9.a2(c0,b)
a=A.X(b)
if(a<=c4*s)return r.$3(new Float64Array(A.V(c0)),0,B.e)
a0=new Float64Array(b6)
a1=new Float64Array(A.V(b))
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
for(;;){if(!(b0<c3)){a9=B.l
break}o=c5.$0()
if(o==null?!1:o){a9=B.m
break}b9.Z(a3,a5)
b9.a2(a5,a4)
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
a1[k]=m-b2*n}if(A.X(a1)<=t){++b0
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
a8=b3}b9.Z(a0,a5)
d=new Float64Array(b7)
for(b5=0;b5<b7;++b5){if(!(b5<b8))return A.a(c0,b5)
t=c0[b5]
q=a5[b5]
if(!(b5<b7))return A.a(d,b5)
d[b5]=t-q}return r.$3(d,b0,a9)},
im(a,b,c,d,e){var t,s,r,q,p,o=null,n=A.h3(new Float64Array(A.V(a)),b,c,o,d,e,o)
if(n.c||!n.d)return o
t=n.a
s=n.b
r=u.S
q=A.Y(s).i("H.E")
p=A.x(A.cb(s,0,A.dk(t,"count",r),q),r)
A.x(A.cb(s,t,o,q),r)
return new A.dM(t,p)},
h3(c0,c1,c2,c3,c4,c5,c6){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1,a2,a3,a4,a5,a6,a7,a8,a9,b0,b1,b2,b3,b4,b5,b6,b7,b8={},b9=J.aL(c2,u.S)
for(t=0;t<c2;++t)b9[t]=t
s=new Int32Array(A.V(b9))
r=new Float64Array(c2)
q=new Float64Array(c2)
b8.a=b8.b=b8.c=b8.d=0
p=new A.fg(b8,s)
o=new A.ff(b8,c1,c0,c2)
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
ii(a,b,c,a0,a1){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d=new Float64Array(A.V(a0))
for(t=a.b,s=d.length,r=b.length,q=a1.a,p=a.r,o=p.length,n=a.w,m=n.length,l=0;l<t;++l){k=q.$0()
if(k==null?!1:k)A.n(B.b)
if(!(l<o))return A.a(p,l)
j=p[l]
if(!(l<m))return A.a(n,l)
i=n[l]
for(h=1;h<j.length;++h){k=++a1.b
if(k>=256){a1.b=0
k=q.$0()
if(k==null?!1:k)A.n(B.b)}if(!(h<j.length))return A.a(j,h)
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
if(g==null?!1:g)A.n(B.b)}if(!(l<s))return A.a(d,l)
g=d[l]
if(!(l<k))return A.a(c,l)
f=c[l]
d.$flags&2&&A.q(d)
d[l]=g/f
if(!isFinite(d[l]))throw A.d(B.q)}for(l=t-1;l>=0;--l){t=q.$0()
if(t==null?!1:t)A.n(B.b)
if(!(l<o))return A.a(p,l)
j=p[l]
if(!(l<m))return A.a(n,l)
i=n[l]
for(h=1;h<j.length;++h){t=++a1.b
if(t>=256){a1.b=0
t=q.$0()
if(t==null?!1:t)A.n(B.b)}if(!(l<s))return A.a(d,l)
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
kh(a5,a6,a7,a8,a9,b0,b1){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1,a2,a3=a6.b,a4=new Float64Array(a3)
for(t=a6.a,s=a6.f,r=a6.d,q=r.length,p=s.length,o=a5.e,n=o.length,m=b1.a,l=a7.length,k=b0.length,j=a6.c,i=j.length,h=0;h<t;h=e){g=m.$0()
if(g==null?!1:g)A.n(B.b)
if(!(h<i))return A.a(j,h)
f=j[h]
e=h+1
if(!(e<i))return A.a(j,e)
d=j[e]
for(c=f,b=0;c<d;++c){g=++b1.b
if(g>=256){b1.b=0
g=m.$0()
if(g==null?!1:g)A.n(B.b)}if(!(c>=0&&c<n))return A.a(o,c)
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
if(g==null?!1:g)A.n(B.b)}if(!(c>=0&&c<q))return A.a(r,c)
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
if(q==null?!1:q)A.n(B.b)}if(!(a1<s))return A.a(t,a1)
a2=t[a1]
q=a4[a1]
if(!(a2>=0&&a2<r))return A.a(a8,a2)
p=a8[a2]
if(!(a2<k))return A.a(b0,a2)
o=b0[a2]
if(!(a1<a3))return A.a(a4,a1)
a4[a1]=q-a9*p*o
if(!isFinite(a4[a1]))throw A.d(B.q)}return a4},
e6:function e6(a,b,c,d,e){var _=this
_.a=a
_.b=b
_.c=c
_.d=d
_.e=e},
aq:function aq(a,b){this.a=a
this.b=b},
Q:function Q(a,b,c,d){var _=this
_.a=a
_.b=b
_.c=c
_.d=d},
cG:function cG(){},
cZ:function cZ(){},
cy:function cy(){},
dM:function dM(a,b){this.a=a
this.b=b},
b0:function b0(a,b){this.a=a
this.b=b},
fv:function fv(a,b,c,d){var _=this
_.a=a
_.b=b
_.c=c
_.d=d},
fw:function fw(a,b,c,d){var _=this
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
fg:function fg(a,b){this.a=a
this.b=b},
ff:function ff(a,b,c,d){var _=this
_.a=a
_.b=b
_.c=c
_.d=d},
d_:function d_(){},
e7:function e7(a,b){this.a=a
this.b=b},
e8:function e8(a,b,c){this.a=a
this.b=b
this.c=c},
f5:function f5(a){this.a=a
this.b=0},
f4:function f4(a,b){var _=this
_.a=a
_.b=b
_.e=_.d=_.c=$},
dh:function dh(){},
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
dg:function dg(a){this.a=a
this.b=0},
de:function de(){},
df:function df(){},
aH(a,b){var t,s,r=A.b([],u.W)
for(t=0;t<3;++t){if(!(t<a.length))return A.a(a,t)
s=a[t]
if(!(t<b.length))return A.a(b,t)
r.push(s.p(0,b[t]))}return r},
i5(a,b){var t,s
if(0>=a.length)return A.a(a,0)
t=a[0]
if(0>=b.length)return A.a(b,0)
t=t.j(0,b[0])
if(1>=a.length)return A.a(a,1)
s=a[1]
if(1>=b.length)return A.a(b,1)
s=t.k(0,s.j(0,b[1]))
if(2>=a.length)return A.a(a,2)
t=a[2]
if(2>=b.length)return A.a(b,2)
return s.k(0,t.j(0,b[2]))},
jO(a,b){var t
if(0>=a.length)return A.a(a,0)
t=a[0].j(0,b.a)
if(1>=a.length)return A.a(a,1)
t=t.k(0,a[1].j(0,b.b))
if(2>=a.length)return A.a(a,2)
return t.k(0,a[2].j(0,b.c))},
i3(a,b){var t,s,r,q
if(1>=a.length)return A.a(a,1)
t=a[1]
if(2>=b.length)return A.a(b,2)
t=t.j(0,b[2])
if(2>=a.length)return A.a(a,2)
s=a[2]
if(1>=b.length)return A.a(b,1)
s=t.p(0,s.j(0,b[1]))
if(2>=a.length)return A.a(a,2)
t=a[2]
if(0>=b.length)return A.a(b,0)
t=t.j(0,b[0])
if(0>=a.length)return A.a(a,0)
r=a[0]
if(2>=b.length)return A.a(b,2)
r=t.p(0,r.j(0,b[2]))
if(0>=a.length)return A.a(a,0)
t=a[0]
if(1>=b.length)return A.a(b,1)
t=t.j(0,b[1])
if(1>=a.length)return A.a(a,1)
q=a[1]
if(0>=b.length)return A.a(b,0)
return A.b([s,r,t.p(0,q.j(0,b[0]))],u.W)},
b5:function b5(a,b,c){this.a=a
this.b=b
this.c=c},
bQ:function bQ(a){this.a=a},
dP:function dP(a){this.a=a},
bN:function bN(a,b){this.a=a
this.b=b},
bP:function bP(a,b){this.a=a
this.b=b},
dz:function dz(a,b){this.c=a
this.d=b},
dC:function dC(){},
dD:function dD(){},
dG:function dG(a){this.a=a},
dE:function dE(){},
dF:function dF(){},
dB:function dB(a){this.a=a},
dA:function dA(a,b){this.a=a
this.b=b},
aK(a,b,c,d,e,f,g){var t=u.i,s=A.x(g,t),r=d==null,q=r?new A.cI(g.length):d,p=A.x(c==null?A.T(g.length,-1/0,!1,t):c,t),o=A.x(f==null?A.T(g.length,1/0,!1,t):f,t)
if(e==null){r=r?null:d.a
r=A.T(r==null?g.length:r,1,!1,t)}else r=e
q=new A.ay(b,s,a,p,o,A.x(r,t),q)
q.bN(a,b,c,d,e,f,g)
return q},
j1(a,b,c,d,e,f,g,h){var t=A.x(c,u.N),s=h==null?A.T(d,g,!1,u.i):h,r=u.i
s=A.x(s,r)
t=new A.aa(b,t,d,a,s,A.x(f==null?A.T(d,e,!1,r):f,r))
t.b5(a,b,c,d,e,f,g,h)
return t},
fQ(a,b,c,d,e){return A.d5(a,b,c,d,1,null,e,null)},
d5(a,b,c,d,e,f,g,h){var t,s=new A.ec(b,d,a),r=A.x(c,u.N),q=u.i,p=A.T(d,g,!1,q)
p=A.x(p,q)
t=A.T(d,e,!1,q)
r=new A.b7(a,b,r,d,s,p,A.x(t,q))
r.b5(s,b,c,d,e,f,g,h)
return r},
i8(a,a0,a1,a2,a3,a4,a5,a6){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b=a4==null
if(b)t=0
else t=a5==null?B.a.ac(a2,0,new A.fe(),u.S):a5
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
if(q)g=$.ad()
else g=new Float64Array(t)
k.push(new A.o(h,g))}else{h=h[i]
g=l+i
if(g<0||g>=t){A.T(t,0,!1,r)
A.n(new A.bT(t,!0,g,null,"Index out of range"))}f=new Float64Array(t)
if(!(g>=0&&g<t))return A.a(f,g)
f[g]=1
k.push(new A.o(h,f))}++i}B.a.q(s,k)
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
jK(a){u.Y.a(a)
return A.aK(a.c,a.a,a.d,a.r,a.f,a.e,a.b)},
jJ(a){u.y.a(a)
if(a instanceof A.b7)return a
return A.j1(a.d,a.a,a.b,a.c,1,a.f,1e-8,a.e)},
hq(a){var t=u.N,s=u.S,r=A.b([],u.ai),q=a.a,p=A.D(q),o=a.b,n=A.D(o)
r=new A.dp(A.x(new A.a4(q,p.i("@(1)").a(A.kQ()),p.i("a4<1,@>")),u.Y),A.x(new A.a4(o,n.i("@(1)").a(A.kP()),n.i("a4<1,@>")),u.y),A.A(t,s),A.A(t,s),A.A(s,u.f),A.A(s,s),r)
r.bM(a)
return r},
fP(a,b,c,d){var t=u.i,s=A.x(c,t)
t=new A.bO(b,s,d,A.x(a==null?A.T(c.length,1,!1,t):a,t))
t.bO(a,b,c,d)
return t},
hv(a,b){var t=u.S
t=new A.cO(a,A.bs(t),A.A(t,u.M))
t.bP(a,b)
return t},
kg(a,b){var t,s,r,q,p,o,n=u.z
n=A.A(n,n)
for(t=a.a,s=t.length,r=u.i,q=0;q<s;++q){p=t[q]
if(!(q<b.length))return A.a(b,q)
o=A.bt(b[q],!1,r)
o.$flags=3
n.m(0,p.a,o)}return A.fM(n,u.N,u.H)},
fb(a){var t,s,r=A.b([],u.w)
for(t=a.length,s=0;s<a.length;a.length===t||(0,A.j)(a),++s)r.push(new Float64Array(A.V(a[s])))
return r},
ih(a,b){var t,s,r=a.length,q=b.length
if(r!==q)return!1
for(t=0;t<r;++t){s=a[t]
if(!(t<q))return A.a(b,t)
if(s!==b[t])return!1}return!0},
kb(a,b,c){},
cL:function cL(){},
dH:function dH(){},
cI:function cI(a){this.a=a},
ay:function ay(a,b,c,d,e,f,g){var _=this
_.a=a
_.b=b
_.c=c
_.d=d
_.e=e
_.f=f
_.r=g},
dI:function dI(){},
aa:function aa(a,b,c,d,e,f){var _=this
_.a=a
_.b=b
_.c=c
_.d=d
_.e=e
_.f=f},
dN:function dN(){},
dO:function dO(){},
b7:function b7(a,b,c,d,e,f,g){var _=this
_.r=a
_.a=b
_.b=c
_.c=d
_.d=e
_.e=f
_.f=g},
ec:function ec(a,b,c){this.a=a
this.b=b
this.c=c},
fe:function fe(){},
cM:function cM(a,b){this.a=a
this.b=b},
dp:function dp(a,b,c,d,e,f,g){var _=this
_.a=a
_.b=b
_.c=c
_.d=d
_.e=e
_.f=f
_.r=g},
dw:function dw(a){this.a=a},
dq:function dq(a){this.a=a},
dr:function dr(){},
ds:function ds(a){this.a=a},
dt:function dt(){},
du:function du(){},
dv:function dv(){},
dx:function dx(){},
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
dJ:function dJ(){},
dK:function dK(){},
cN:function cN(a,b,c,d,e,f,g,h){var _=this
_.a=a
_.b=b
_.c=c
_.d=d
_.e=e
_.f=f
_.r=g
_.w=h},
ar:function ar(a,b){this.a=a
this.b=b},
dL:function dL(){},
b_:function b_(a,b,c){this.a=a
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
f9:function f9(a,b,c,d,e,f,g,h,i,j,k,l,m){var _=this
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
eK:function eK(a,b,c,d,e,f){var _=this
_.a=a
_.b=b
_.c=c
_.d=d
_.e=e
_.f=f},
aT:function aT(a,b,c){this.a=a
this.b=b
this.c=c},
eJ:function eJ(a,b,c,d){var _=this
_.a=a
_.b=b
_.c=c
_.d=d},
dc:function dc(a,b,c,d,e,f,g,h,i,j,k,l,m){var _=this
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
eO:function eO(a){this.a=a},
eP:function eP(){},
eR:function eR(a,b,c,d,e,f){var _=this
_.a=a
_.b=b
_.c=c
_.d=d
_.e=e
_.f=f},
eQ:function eQ(a){this.a=a},
eS:function eS(){},
eM:function eM(a){this.a=a},
eN:function eN(a){this.a=a},
C(a,b){var t,s,r=A.b([],u.W)
for(t=0;t<a.length;++t){s=a[t]
if(!(t<b.length))return A.a(b,t)
r.push(s.p(0,b[t]))}return r},
fc(a,b){var t,s
if(0>=a.length)return A.a(a,0)
t=a[0]
if(1>=b.length)return A.a(b,1)
t=t.j(0,b[1])
if(1>=a.length)return A.a(a,1)
s=a[1]
if(0>=b.length)return A.a(b,0)
return t.p(0,s.j(0,b[0]))},
fd(a,b){var t,s
if(0>=a.length)return A.a(a,0)
t=a[0]
if(0>=b.length)return A.a(b,0)
t=t.j(0,b[0])
if(1>=a.length)return A.a(a,1)
s=a[1]
if(1>=b.length)return A.a(b,1)
return t.k(0,s.j(0,b[1]))},
jh(a){var t,s,r,q,p,o,n,m,l,k,j,i,h="kind",g=u.N,f=A.A(g,u.H)
for(t=u.P,s=t.a(a.h(0,"points")).ga6(),s=s.gv(s),r=u.j,q=u.n;s.l();){p=s.gt()
o=p.a
n=A.b([],q)
for(p=r.a(p.b),m=p.length,l=0;l<p.length;p.length===m||(0,A.j)(p),++l)n.push(A.J(p[l]))
f.m(0,"p"+o,n)}g=A.A(g,u.C)
for(s=r.a(a.h(0,"curves")),q=s.length,l=0;l<s.length;s.length===q||(0,A.j)(s),++l){k=s[l]
p=A.G(J.c(k,"id"))
t.a(k)
o=A.G(k.h(0,"id"))
n=A.G(k.h(0,h))
m=A.m(J.I(k.h(0,h),"circle")?k.h(0,"center"):k.h(0,"from"))
j=J.I(k.h(0,h),"circle")?null:"p"+A.m(k.h(0,"to"))
if(J.I(k.h(0,h),"line"))i=null
else{i=k.h(0,"bulge")
i=A.J(i==null?k.h(0,"radius"):i)}g.m(0,p,new A.an(o,n,"p"+m,j,i))}s=A.b([],u._)
for(r=r.a(a.h(0,"rules")),q=r.length,l=0;l<r.length;r.length===q||(0,A.j)(r),++l)s.push(t.a(r[l]))
return new A.d6(f,g,s)},
ke(a,b,c){var t,s=a==null?null:a+" "+J.iP(c," "),r=s==null,q=r?null:$.dj.h(0,s)
if(q!=null)return q
t=A.hv(A.hq(b.bA(c)),null)
if(!r){if($.dj.a>3)$.dj.bu(0)
$.dj.m(0,s,t)}return t},
kO(a5){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1,a2,a3,a4=null
try{a0={}
t=u.P.a(B.j.bv(a5,a4))
s=J.I(J.c(t,"space"),!0)?A.js(t):A.jh(t)
a1=u.c.a(J.c(t,"targets"))
if(a1==null)a1=B.aa
a2=u.N
r=a1.aj(0,new A.fy(),a2,u.H)
a0.a=s.gcF()
q=A.h1(J.c(t,"key"))
a1=A.i0(J.c(t,"limit"))
p=A.fN(0,a1==null?4000:a1)
o=new A.fB(a0,q,s,r,p)
a1=r
n=o.$1(new A.a3(a1,A.k(a1).i("a3<1>")))
if(n.a!==B.k&&r.a!==0){n=o.$2$wish(B.v,!0)
if(n.a!==B.k)n=o.$1(B.v)}if(s instanceof A.dd&&r.a===0){m=a0.a
l=1
for(;;){if(n.a!==B.k){a1=l
if(typeof a1!=="number")return a1.A()
a1=a1<4}else a1=!1
if(!a1)break
a0.a=s.cl(m,l)
k=o.$1(B.v)
if(k.a===B.k)n=k
a1=l
if(typeof a1!=="number")return a1.k()
l=a1+1}}if(n.a!==B.k){j=A.b([],u.df)
n.d.G(0,new A.fz(j))
J.hk(j,new A.fA())
f=n.a
i=A.b([],u.s)
for(e=j,e=A.cb(e,0,A.dk(4,"count",u.S),A.D(e).c),c=e.$ti,e=new A.ak(e,e.gu(0),c.i("ak<N.E>")),c=c.i("N.E");e.l();){a1=e.d
h=a1==null?c.a(a1):a1
J.ag(i,h.a)}i=B.j.U(A.aO(["status","unsolved","cause",f.b,"rules",i],a2,u.K),a4)
return i}g=n.c
f=A.A(a2,u.z)
J.a8(f,"status","solved")
e=A.A(a2,u.fG)
for(i=s.a,i=new A.at(i,i.r,i.e,A.k(i).i("at<1>"));i.l();){d=i.d
J.a8(e,J.iR(d,1),J.c(g,d))}J.a8(f,"points",e)
c=A.A(a2,u.i)
for(i=s.b,i=new A.S(i,i.r,i.e,A.k(i).i("S<2>"));i.l();){b=i.d
if(b.e!=null){e=b.a
a1=J.c(g,"c"+b.a)
if(0>=a1.length)return A.a(a1,0)
J.a8(c,e,a1[0])}}J.a8(f,"curves",c)
if(J.I(J.c(t,"freedom"),!0))J.iJ(f,A.jP(s,s.cE().b,g))
i=B.j.U(f,a4)
return i}catch(a3){a=A.cx(a3)
$.dj.bu(0)
i=B.j.U(A.aO(["status","unsolved","cause",A.m(a),"rules",[]],u.N,u.K),a4)
return i}},
jP(c8,c9,d0){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1,a2,a3,a4,a5,a6,a7,a8,a9,b0,b1,b2,b3,b4,b5,b6,b7,b8,b9,c0,c1,c2,c3,c4=u.N,c5=u.S,c6=A.A(c4,c5),c7=A.b([],u.n)
for(t=c8.a,s=A.k(t).i("at<1>"),r=new A.at(t,t.r,t.e,s),q=u.i,p=0;r.l();){o=r.d
n=t.h(0,o).length
c6.m(0,o,p)
p+=n
B.a.B(c7,A.T(n,1,!1,q))}m=c8.gao()
for(r=c8.b,o=A.k(r).i("S<2>"),l=new A.S(r,r.r,r.e,o),k=1/m;l.l();){j=l.d
if(j.e==null)continue
i=p+1
c6.m(0,"c"+j.a,p)
B.a.q(c7,j.b==="arc"?k:1)
p=i}h=A.b([],u.gn)
g=A.bs(c4)
for(l=c9.length,k=u.w,f=0;f<l;++f){e=c9[f]
j=A.b([],k)
for(d=e.b,c=d.length,b=0;b<c;++b){a=d0.h(0,d[b])
a.toString
j.push(new Float64Array(A.V(a)))}a=e.c
a0=new Float64Array(a)
a1=A.b([],k)
for(a2=j.length,b=0;b<j.length;j.length===a2||(0,A.j)(j),++b){a3=j[b]
a1.push(new Float64Array(a*a3.length))}e.d.$3(j,a0,a1)
for(a4=!1,a5=0;a5<a;++a5){a6=new Float64Array(p)
for(a7=0;a7<j.length;++a7){if(!(a7<c))return A.a(d,a7)
a8=c6.h(0,d[a7])
if(!(a7<j.length))return A.a(j,a7)
a9=j[a7].length
if(a8==null)continue
for(a2=a1.length,b0=a5*a9,b1=c7.length,b2=0;b2<a9;++b2){b3=a8+b2
if(!(b3<p))return A.a(a6,b3)
b4=a6[b3]
if(!(a7<a2))return A.a(a1,a7)
b5=a1[a7]
b6=b0+b2
if(!(b6<b5.length))return A.a(b5,b6)
b6=b5[b6]
if(!(b3<b1))return A.a(c7,b3)
b5=c7[b3]
if(!(b3<p))return A.a(a6,b3)
a6[b3]=b4+b6*b5}}b7=B.d.ac(a6,0,new A.fh(),q)
for(a2=h.length,b=0;b<a2;++b){b0=h[b]
b8=b0.a
b9=b0.b
if(!(b8>=0&&b8<p))return A.a(a6,b8)
c0=a6[b8]
if(c0!==0)for(b0=b9.length,c1=0;c1<p;++c1){if(!(c1<p))return A.a(a6,c1)
b1=a6[c1]
if(!(c1<b0))return A.a(b9,c1)
b3=b9[c1]
if(!(c1<p))return A.a(a6,c1)
a6[c1]=b1-c0*b3}}for(b8=0,c1=1;c1<p;++c1){if(!(c1<p))return A.a(a6,c1)
b0=a6[c1]
if(!(b8>=0&&b8<p))return A.a(a6,b8)
if(Math.abs(b0)>Math.abs(a6[b8]))b8=c1}if(b7!==0){if(!(b8>=0&&b8<p))return A.a(a6,b8)
b0=Math.abs(a6[b8])<=1e-7*b7}else b0=!0
if(b0)continue
if(!(b8>=0&&b8<p))return A.a(a6,b8)
c0=a6[b8]
for(c1=0;c1<p;++c1){if(!(c1<p))return A.a(a6,c1)
b0=a6[c1]
if(!(c1<p))return A.a(a6,c1)
a6[c1]=b0/c0}for(b=0;b<a2;++b){b9=h[b].b
b0=b9.length
if(!(b8<b0))return A.a(b9,b8)
c2=b9[b8]
if(c2!==0)for(b1=b9.$flags|0,c1=0;c1<p;++c1){if(!(c1<b0))return A.a(b9,c1)
b3=b9[c1]
if(!(c1<p))return A.a(a6,c1)
b4=a6[c1]
b1&2&&A.q(b9)
b9[c1]=b3-c2*b4}}B.a.q(h,new A.bd(b8,a6))
a4=!0}if(!a4)g.q(0,B.i.a3(e.a,1))}q=A.bs(c5)
for(l=h.length,f=0;f<h.length;h.length===l||(0,A.j)(h),++f){k={}
j=h[f]
k.a=k.b=null
k.b=j.a
k.a=j.b
if(A.hw(p,c5).ab(0,new A.fi(k)))q.q(0,k.b)}c3=new A.fj(q,c6)
c5=u.s
q=A.b([],c5)
for(s=new A.at(t,t.r,t.e,s);s.l();){l=s.d
if(c3.$2(l,t.h(0,l).length))q.push(l)}t=h.length
s=A.O(g,g.$ti.c)
l=A.b([],c5)
for(k=q.length,f=0;f<q.length;q.length===k||(0,A.j)(q),++f)l.push(B.i.a3(q[f],1))
c5=A.b([],c5)
for(r=new A.S(r,r.r,r.e,o);r.l();){o=r.d
k=!1
if(B.a.X(q,o.c)){j=o.d
if(j==null||B.a.X(q,j))k=o.e==null||c3.$2("c"+o.a,1)}if(k)c5.push(o.a)}return A.aO(["degrees",p-t,"spare",s,"settledPoints",l,"settledCurves",c5],c4,u.z)},
i6(a,b){var t,s
if(0>=a.length)return A.a(a,0)
t=a[0]
if(0>=b.length)return A.a(b,0)
t=t.j(0,b[0])
if(1>=a.length)return A.a(a,1)
s=a[1]
if(1>=b.length)return A.a(b,1)
s=t.k(0,s.j(0,b[1]))
if(2>=a.length)return A.a(a,2)
t=a[2]
if(2>=b.length)return A.a(b,2)
return s.k(0,t.j(0,b[2]))},
i4(a,b){var t,s,r,q
if(1>=a.length)return A.a(a,1)
t=a[1]
if(2>=b.length)return A.a(b,2)
t=t.j(0,b[2])
if(2>=a.length)return A.a(a,2)
s=a[2]
if(1>=b.length)return A.a(b,1)
s=t.p(0,s.j(0,b[1]))
if(2>=a.length)return A.a(a,2)
t=a[2]
if(0>=b.length)return A.a(b,0)
t=t.j(0,b[0])
if(0>=a.length)return A.a(a,0)
r=a[0]
if(2>=b.length)return A.a(b,2)
r=t.p(0,r.j(0,b[2]))
if(0>=a.length)return A.a(a,0)
t=a[0]
if(1>=b.length)return A.a(b,1)
t=t.j(0,b[1])
if(1>=a.length)return A.a(a,1)
q=a[1]
if(0>=b.length)return A.a(b,0)
return A.b([s,r,t.p(0,q.j(0,b[0]))],u.W)},
js(a){var t,s,r,q,p,o,n,m,l,k,j,i,h,g="kind",f=u.N,e=A.hD(a,f,u.z)
e.m(0,"curves",[])
t=A.A(f,u.H)
for(s=u.P,r=s.a(e.h(0,"points")).ga6(),r=r.gv(r),q=u.j,p=u.n;r.l();){o=r.gt()
n=o.a
m=A.b([],p)
for(o=q.a(o.b),l=o.length,k=0;k<o.length;o.length===l||(0,A.j)(o),++k)m.push(A.J(o[k]))
t.m(0,"p"+n,m)}f=A.A(f,u.C)
for(r=q.a(e.h(0,"curves")),p=r.length,k=0;k<r.length;r.length===p||(0,A.j)(r),++k){j=r[k]
o=A.G(J.c(j,"id"))
s.a(j)
n=A.G(j.h(0,"id"))
m=A.G(j.h(0,g))
l=A.m(J.I(j.h(0,g),"circle")?j.h(0,"center"):j.h(0,"from"))
i=J.I(j.h(0,g),"circle")?null:"p"+A.m(j.h(0,"to"))
if(J.I(j.h(0,g),"line"))h=null
else{h=j.h(0,"bulge")
h=A.J(h==null?j.h(0,"radius"):h)}f.m(0,o,new A.an(n,m,"p"+l,i,h))}r=A.b([],u._)
for(e=q.a(e.h(0,"rules")),q=e.length,k=0;k<e.length;e.length===q||(0,A.j)(e),++k)r.push(s.a(e[k]))
return new A.dd(t,f,r)},
an:function an(a,b,c,d,e){var _=this
_.a=a
_.b=b
_.c=c
_.d=d
_.e=e},
d6:function d6(a,b,c){this.a=a
this.b=b
this.c=c},
ev:function ev(a,b){this.a=a
this.b=b},
ez:function ez(a){this.a=a},
ew:function ew(a,b){this.a=a
this.b=b},
ex:function ex(a,b){this.a=a
this.b=b},
eA:function eA(){},
ey:function ey(){},
ed:function ed(a){this.a=a},
ee:function ee(a){this.a=a},
ef:function ef(a){this.a=a},
en:function en(a,b,c,d){var _=this
_.a=a
_.b=b
_.c=c
_.d=d},
eo:function eo(a,b,c,d){var _=this
_.a=a
_.b=b
_.c=c
_.d=d},
ep:function ep(a){this.a=a},
eq:function eq(a,b,c,d){var _=this
_.a=a
_.b=b
_.c=c
_.d=d},
er:function er(a,b,c,d,e){var _=this
_.a=a
_.b=b
_.c=c
_.d=d
_.e=e},
es:function es(a,b,c,d,e){var _=this
_.a=a
_.b=b
_.c=c
_.d=d
_.e=e},
et:function et(a,b,c){this.a=a
this.b=b
this.c=c},
eu:function eu(a){this.a=a},
eg:function eg(a){this.a=a},
eh:function eh(a){this.a=a},
ei:function ei(){},
ej:function ej(a,b){this.a=a
this.b=b},
ek:function ek(a,b){this.a=a
this.b=b},
el:function el(a,b,c,d){var _=this
_.a=a
_.b=b
_.c=c
_.d=d},
eB:function eB(a){this.a=a},
em:function em(a){this.a=a},
eC:function eC(){},
fy:function fy(){},
fB:function fB(a,b,c,d,e){var _=this
_.a=a
_.b=b
_.c=c
_.d=d
_.e=e},
fz:function fz(a){this.a=a},
fx:function fx(){},
fA:function fA(){},
fh:function fh(){},
fi:function fi(a){this.a=a},
fj:function fj(a,b){this.a=a
this.b=b},
fk:function fk(a,b,c){this.a=a
this.b=b
this.c=c},
dd:function dd(a,b,c){this.a=a
this.b=b
this.c=c},
f3:function f3(a){this.a=a},
f1:function f1(a,b){this.a=a
this.b=b},
f2:function f2(a,b){this.a=a
this.b=b},
eT:function eT(a){this.a=a},
eU:function eU(){},
eV:function eV(a,b){this.a=a
this.b=b},
eW:function eW(){},
eX:function eX(){},
eY:function eY(){},
eZ:function eZ(){},
f_:function f_(a){this.a=a},
f0:function f0(a,b){this.a=a
this.b=b},
kN(g0){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1,a2,a3,a4,a5,a6,a7,a8,a9,b0,b1,b2,b3,b4,b5,b6,b7,b8,b9,c0,c1,c2,c3,c4,c5,c6,c7,c8,c9,d0,d1,d2,d3,d4,d5,d6,d7,d8,d9,e0,e1,e2,e3,e4,e5,e6,e7,e8,e9,f0,f1,f2,f3=null,f4="kind",f5="length",f6="angle",f7="edge",f8="other",f9="point"
try{t=u.P.a(B.j.bv(g0,f3))
e0=u.j
s=e0.a(J.c(t,"points"))
r=e0.a(J.c(t,"constraints"))
q=u.c.a(J.c(t,"target"))
if(J.y(s)<3||J.hj(r))throw A.d(B.t)
if(J.y(s)>32||J.y(r)>48){j=B.j.U(A.aO(["status","too-large","points",J.y(s),"constraints",J.y(r)],u.N,u.K),f3)
return j}p=0
for(;;){e1=p
e2=J.y(r)
if(typeof e1!=="number")return e1.A()
if(!(e1<e2))break
o=J.c(r,p)
if(J.I(J.c(o,f4),f5)&&A.J(J.c(o,f5))<0.01){j=B.j.U(A.aO(["status","below-minimum","relation",p],u.N,u.K),f3)
return j}if(J.I(J.c(o,f4),f6)){n=A.J(J.c(o,f6))
e1=n
if(typeof e1!=="number")return e1.A()
if(!(e1<0.01)){e1=n
if(typeof e1!=="number")return e1.V()
e1=e1>179.99}else e1=!0
if(e1){j=B.j.U(A.aO(["status","below-minimum","relation",p],u.N,u.K),f3)
return j}}e1=p
if(typeof e1!=="number")return e1.k()
p=e1+1}e1=u.N
e2=u.Y
e3=u.y
e4=!0
if(isFinite(1e-7))e4=!isFinite(1e-9)
if(e4)A.n(A.u("Geometry tolerances must be finite and positive.",f3))
m=new A.dz(A.A(e1,e2),A.A(e1,e3))
l=m.cK("origin",B.ag,!0)
k=new A.bP(l,B.ah.aT())
j=A.b([],u.fD)
i=0
e4=u.n
e5=isFinite(0)
for(;;){e6=i
e7=J.y(s)
if(typeof e6!=="number")return e6.A()
if(!(e6<e7))break
e6="p"+A.m(i)
e7=A.J(J.c(J.c(s,i),0))
e8=A.J(J.c(J.c(s,i),1))
e9=J.I(i,0)
if(!(isFinite(e7)&&isFinite(e8)&&e5))A.n(A.u("A point must be finite.",f3))
e7=A.aK(e9,e6,f3,f3,f3,f3,A.b([e7,e8,0],e4))
e8=m.c
e9=e7.a
if(e8.N(e9))A.n(A.u("Duplicate geometric parameter "+e9+".",f3))
e8.m(0,e9,e7)
J.ag(j,new A.bQ(e6))
e6=i
if(typeof e6!=="number")return e6.k()
i=e6+1}h=j
g=1
for(;;){j=g
e5=J.y(h)
if(typeof j!=="number")return j.A()
if(!(j<e5))break
m.aU("xy"+A.m(g),J.c(h,g),k)
j=g
if(typeof j!=="number")return j.k()
g=j+1}f=new A.fI(h)
e=0
j=u.t
e5=u.s
for(;;){e6=e
e7=J.y(r)
if(typeof e6!=="number")return e6.A()
if(!(e6<e7))break
d=J.c(r,e)
c="constraint"+A.m(e)
b=A.G(J.c(d,f4))
switch(b){case"horizontal":a=f.$1(A.t(J.c(d,f7)))
m.aU(c,a.b,new A.bP(a.a,B.ai.aT()))
break
case"vertical":a0=f.$1(A.t(J.c(d,f7)))
m.aU(c,a0.b,new A.bP(a0.a,B.aj.aT()))
break
case"length":a1=f.$1(A.t(J.c(d,f7)))
a2=A.J(J.c(d,f5))
m.cp(c,a1.a,a1.b,m.co("length"+A.m(e),a2,0.01))
break
case"parallel":m.cH(c,f.$1(A.t(J.c(d,f7))),f.$1(A.t(J.c(d,f8))))
break
case"perpendicular":m.cI(c,f.$1(A.t(J.c(d,f7))),f.$1(A.t(J.c(d,f8))))
break
case"equal":m.cs(c,f.$1(A.t(J.c(d,f7))),f.$1(A.t(J.c(d,f8))))
break
case"angle":a3=A.J(J.c(d,f6))
e6=a3
if(typeof e6!=="number")return e6.j()
a4=e6*3.141592653589793/180
m.ck(c,f.$1(A.t(J.c(d,f7))),f.$1(A.t(J.c(d,f8))),m.bw("angle"+A.m(e),a4,0.000001,3.141591653589793))
break
case"midpoint":a5=J.c(h,A.t(J.c(d,f9)))
a6=f.$1(A.t(J.c(d,f7)))
a7=A.b([a5.a,a6.a.a,a6.b.a],e5)
e6=a7
e6=A.aP(e6,A.D(e6).c)
f0=A.O(e6,A.k(e6).c)
a8=f0
a9=A.b([],j)
for(e6=a7,e7=e6.length,f1=0;f1<e6.length;e6.length===e7||(0,A.j)(e6),++f1){b0=e6[f1]
J.ag(a9,J.fL(a8,b0))}b1=a9
m.af(A.d5(new A.fD(b1),c,a8,2,1,f3,1e-7,f3))
break
case"symmetric":b2=J.c(h,A.t(J.c(d,f9)))
b3=J.c(h,A.t(J.c(d,"otherPoint")))
b4=f.$1(A.t(J.c(d,"axis")))
b5=A.b([b2.a,b3.a,b4.a.a,b4.b.a],e5)
e6=b5
e6=A.aP(e6,A.D(e6).c)
f0=A.O(e6,A.k(e6).c)
b6=f0
b7=A.b([],j)
for(e6=b5,e7=e6.length,f1=0;f1<e6.length;e6.length===e7||(0,A.j)(e6),++f1){b8=e6[f1]
J.ag(b7,J.fL(b6,b8))}b9=b7
m.af(A.d5(new A.fE(b9),c,b6,2,1,f3,1e-7,f3))
break
case"concentric":c0=f.$1(A.t(J.c(d,f7)))
c1=f.$1(A.t(J.c(d,f8)))
c2=A.J(J.c(d,"bulge"))
c3=A.J(J.c(d,"otherBulge"))
if(J.hg(c2)<1e-10||J.hg(c3)<1e-10)throw A.d(B.t)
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
e6=A.aP(e6,A.D(e6).c)
f0=A.O(e6,A.k(e6).c)
c7=f0
c8=A.b([],j)
for(e6=c6,e7=e6.length,f1=0;f1<e6.length;e6.length===e7||(0,A.j)(e6),++f1){c9=e6[f1]
J.ag(c8,J.fL(c7,c9))}d0=c8
m.af(A.d5(new A.fF(d0,c4,c5),c,c7,2,1,f3,1e-7,f3))
break
default:throw A.d(B.t)}e6=e
if(typeof e6!=="number")return e6.k()
e=e6+1}d1=A.b([],u.u)
if(q!=null){d2=A.t(q.h(0,"index"))
d3=e0.a(q.h(0,f9))
a9=d2
if(typeof a9!=="number")return a9.A()
if(!(a9<1)){a9=d2
b7=J.y(h)
if(typeof a9!=="number")return a9.cU()
a9=a9>=b7||J.y(d3)!==2}else a9=!0
if(a9)throw A.d(B.t)
J.ag(d1,A.fP(f3,J.c(h,d2).a,A.b([A.J(J.c(d3,0)),A.J(J.c(d3,1)),0],e4),1))}a9=m
b7=a9.c
a9=a9.d
d4=A.hv(A.hq(new A.cM(A.x(new A.aj(b7,A.k(b7).i("aj<2>")),e2),A.x(new A.aj(a9,A.k(a9).i("aj<2>")),e3))),f3).bJ(d1)
if(d4.a!==B.k){d5=A.b([],u.dx)
d4.d.G(0,new A.fG(d5))
J.hk(d5,new A.fH())
a9=d4.a
d6=A.b([],j)
for(j=d5,j=A.cb(j,0,A.dk(4,"count",u.S),A.D(j).c),b7=j.$ti,j=new A.ak(j,j.gu(0),b7.i("ak<N.E>")),b7=b7.i("N.E");j.l();){c8=j.d
d7=c8==null?b7.a(c8):c8
J.ag(d6,d7.a)}j=B.j.U(A.aO(["status","unsolved","cause",a9.b,"relations",d6],e1,u.K),f3)
return j}j=d4.gcC()
d8=A.b([],u.gy)
for(a9=h,b7=a9.length,f1=0;f1<a9.length;a9.length===b7||(0,A.j)(a9),++f1){d9=a9[f1]
c8=d4.c.h(0,d9.a)
c8.toString
J.ag(d8,J.iS(c8,2).cO(0))}j=B.j.U(A.aO(["status","solved","degrees",j,"points",d8],e1,u.X),f3)
return j}catch(f2){j=u.N
j=B.j.U(A.aO(["status","unsolved"],j,j),f3)
return j}},
kI(){var t=v.G
t.solveBrickwrightOutline=A.ia(new A.fs())
t.solveBrickwrightDrawing=A.ia(new A.ft())},
fI:function fI(a){this.a=a},
fD:function fD(a){this.a=a},
fE:function fE(a){this.a=a},
fF:function fF(a,b,c){this.a=a
this.b=b
this.c=c},
fG:function fG(a){this.a=a},
fC:function fC(){},
fH:function fH(){},
fs:function fs(){},
ft:function ft(){},
kR(a){throw A.K(A.hA(a),new Error())},
Z(){throw A.K(A.j7(""),new Error())},
cw(){throw A.K(A.j6(""),new Error())},
kS(){throw A.K(A.hA(""),new Error())},
ia(a){var t
if(typeof a=="function")throw A.d(A.u("Attempting to rewrap a JS function.",null))
t=function(b,c){return function(d){return b(c,d,arguments.length)}}(A.jI,a)
t[$.hd()]=a
return t},
jI(a,b,c){u.Z.a(a)
if(A.t(c)>=1)return a.$1(b)
return a.$0()},
ir(a,b,c){A.kn(c,u.o,"T","max")
return Math.max(c.a(a),c.a(b))}},B={}
var w=[A,J,B]
var $={}
A.fT.prototype={}
J.cQ.prototype={
S(a,b){return a===b},
gE(a){return A.cW(a)},
n(a){return"Instance of '"+A.cX(a)+"'"},
gR(a){return A.aI(A.h4(this))}}
J.bV.prototype={
n(a){return String(a)},
am(a,b){A.i_(b)
return b&&a},
gE(a){return a?519018:218159},
gR(a){return A.aI(u.x)},
$ia5:1,
$ir:1}
J.bW.prototype={
S(a,b){return null==b},
n(a){return"null"},
gE(a){return 0},
$ia5:1}
J.bY.prototype={$iab:1}
J.aN.prototype={
gE(a){return 0},
n(a){return String(a)}}
J.cV.prototype={}
J.aF.prototype={}
J.aA.prototype={
n(a){var t=a[$.iw()]
if(t==null)t=a[$.hd()]
if(t==null)return this.bL(a)
return"JavaScript function for "+J.aW(t)},
$iax:1}
J.bo.prototype={
gE(a){return 0},
n(a){return String(a)}}
J.bq.prototype={
gE(a){return 0},
n(a){return String(a)}}
J.p.prototype={
q(a,b){A.D(a).c.a(b)
a.$flags&1&&A.q(a,29)
a.push(b)},
B(a,b){A.D(a).i("h<1>").a(b)
a.$flags&1&&A.q(a,"addAll",2)
this.bV(a,b)
return},
bV(a,b){var t,s
u.b.a(b)
t=b.length
if(t===0)return
if(a===b)throw A.d(A.a1(a))
for(s=0;s<t;++s)a.push(b[s])},
ad(a,b,c){var t=A.D(a)
return new A.a4(a,t.D(c).i("1(2)").a(b),t.i("@<1>").D(c).i("a4<1,2>"))},
aS(a,b){var t,s=A.T(a.length,"",!1,u.N)
for(t=0;t<a.length;++t)this.m(s,t,A.m(a[t]))
return s.join(b)},
I(a,b){return A.cb(a,0,A.dk(b,"count",u.S),A.D(a).c)},
ac(a,b,c,d){var t,s,r
d.a(b)
A.D(a).D(d).i("1(1,2)").a(c)
t=a.length
for(s=b,r=0;r<t;++r){s=c.$2(s,a[r])
if(a.length!==t)throw A.d(A.a1(a))}return s},
K(a,b){if(!(b>=0&&b<a.length))return A.a(a,b)
return a[b]},
gaN(a){if(a.length>0)return a[0]
throw A.d(A.bU())},
gai(a){var t=a.length
if(t>0)return a[t-1]
throw A.d(A.bU())},
W(a,b){var t,s
A.D(a).i("r(1)").a(b)
t=a.length
for(s=0;s<t;++s){if(b.$1(a[s]))return!0
if(a.length!==t)throw A.d(A.a1(a))}return!1},
b0(a,b){var t,s,r,q,p,o=A.D(a)
o.i("e(1,1)?").a(b)
a.$flags&2&&A.q(a,"sort")
t=a.length
if(t<2)return
if(b==null)b=J.jX()
if(t===2){s=a[0]
r=a[1]
o=b.$2(s,r)
if(typeof o!=="number")return o.V()
if(o>0){a[0]=r
a[1]=s}return}q=0
if(o.c.b(null))for(p=0;p<a.length;++p)if(a[p]===void 0){a[p]=null;++q}a.sort(A.ko(b,2))
if(q>0)this.cb(a,q)},
b_(a){return this.b0(a,null)},
cb(a,b){var t,s=a.length
for(;t=s-1,s>0;s=t)if(a[t]===null){a[t]=void 0;--b
if(b===0)break}},
Y(a,b){var t,s=a.length
if(0>=s)return-1
for(t=0;t<s;++t){if(!(t<a.length))return A.a(a,t)
if(J.I(a[t],b))return t}return-1},
X(a,b){var t
for(t=0;t<a.length;++t)if(J.I(a[t],b))return!0
return!1},
gH(a){return a.length===0},
gbz(a){return a.length!==0},
n(a){return A.fS(a,"[","]")},
gv(a){return new J.aX(a,a.length,A.D(a).i("aX<1>"))},
gE(a){return A.cW(a)},
gu(a){return a.length},
h(a,b){A.t(b)
if(!(b>=0&&b<a.length))throw A.d(A.dl(a,b))
return a[b]},
m(a,b,c){A.D(a).c.a(c)
a.$flags&2&&A.q(a)
if(!(b>=0&&b<a.length))throw A.d(A.dl(a,b))
a[b]=c},
cv(a,b){var t
A.D(a).i("r(1)").a(b)
if(0>=a.length)return-1
for(t=0;t<a.length;++t)if(b.$1(a[t]))return t
return-1},
$ias:1,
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
J.dR.prototype={}
J.aX.prototype={
gt(){var t=this.d
return t==null?this.$ti.c.a(t):t},
l(){var t,s=this,r=s.a,q=r.length
if(s.b!==q){r=A.j(r)
throw A.d(r)}t=s.c
if(t>=q){s.d=null
return!1}s.d=r[t]
s.c=t+1
return!0},
$iM:1}
J.b1.prototype={
T(a,b){var t
A.J(b)
if(a<b)return-1
else if(a>b)return 1
else if(a===b){if(a===0){t=this.gaR(b)
if(this.gaR(a)===t)return 0
if(this.gaR(a))return-1
return 1}return 0}else if(isNaN(a)){if(isNaN(b))return 0
return 1}else return-1},
gaR(a){return a===0?1/a<0:a<0},
bt(a){return Math.abs(a)},
cu(a){var t,s
if(a>=0){if(a<=2147483647)return a|0}else if(a>=-2147483648){t=a|0
return a===t?t:t-1}s=Math.floor(a)
if(isFinite(s))return s
throw A.d(A.d4(""+a+".floor()"))},
aM(a,b,c){if(this.T(b,c)>0)throw A.d(A.ik(b))
if(this.T(a,b)<0)return b
if(this.T(a,c)>0)return c
return a},
n(a){if(a===0&&1/a<0)return"-0.0"
else return""+a},
gE(a){var t,s,r,q,p=a|0
if(a===p)return p&536870911
t=Math.abs(a)
s=Math.log(t)/0.6931471805599453|0
r=Math.pow(2,s)
q=t<1?t/r:r/t
return((q*9007199254740992|0)+(q*3542243181176521|0))*599197+s*1259&536870911},
bI(a,b){var t=a%b
if(t===0)return 0
if(t>0)return t
return t+b},
b4(a,b){if((a|0)===a)if(b>=1||b<-1)return a/b|0
return this.bo(a,b)},
a5(a,b){return(a|0)===a?a/b|0:this.bo(a,b)},
bo(a,b){var t=a/b
if(t>=-2147483648&&t<=2147483647)return t|0
if(t>0){if(t!==1/0)return Math.floor(t)}else if(t>-1/0)return Math.ceil(t)
throw A.d(A.d4("Result of truncating division is "+A.m(t)+": "+A.m(a)+" ~/ "+b))},
bl(a,b){var t
if(a>0)t=this.cd(a,b)
else{t=b>31?31:b
t=a>>t>>>0}return t},
cd(a,b){return b>31?0:a>>>b},
gR(a){return A.aI(u.o)},
$iah:1,
$ii:1,
$ia_:1}
J.bn.prototype={
bt(a){return Math.abs(a)},
gR(a){return A.aI(u.S)},
$ia5:1,
$ie:1}
J.bX.prototype={
gR(a){return A.aI(u.i)},
$ia5:1}
J.aM.prototype={
b1(a,b){var t=b.length
if(t>a.length)return!1
return b===a.substring(0,t)},
a8(a,b,c){return a.substring(b,A.fW(b,c,a.length))},
a3(a,b){return this.a8(a,b,null)},
j(a,b){var t,s
if(0>=b)return""
if(b===1||a.length===0)return a
if(b!==b>>>0)throw A.d(B.S)
for(t=a,s="";;){if((b&1)===1)s=t+s
b=b>>>1
if(b===0)break
t+=t}return s},
cG(a,b,c){var t=b-a.length
if(t<=0)return a
return this.j(c,t)+a},
T(a,b){var t
A.G(b)
if(a===b)t=0
else t=a<b?-1:1
return t},
n(a){return a},
gE(a){var t,s,r
for(t=a.length,s=0,r=0;r<t;++r){s=s+a.charCodeAt(r)&536870911
s=s+((s&524287)<<10)&536870911
s^=s>>6}s=s+((s&67108863)<<3)&536870911
s^=s>>11
return s+((s&16383)<<15)&536870911},
gR(a){return A.aI(u.N)},
gu(a){return a.length},
h(a,b){A.t(b)
if(b>=a.length)throw A.d(A.dl(a,b))
return a[b]},
$ias:1,
$ia5:1,
$iah:1,
$ihF:1,
$il:1}
A.br.prototype={
n(a){return"LateInitializationError: "+this.a}}
A.e5.prototype={}
A.v.prototype={}
A.N.prototype={
gv(a){var t=this
return new A.ak(t,t.gu(t),A.k(t).i("ak<N.E>"))},
gH(a){return this.gu(this)===0},
ab(a,b){var t,s,r=this
A.k(r).i("r(N.E)").a(b)
t=r.gu(r)
for(s=0;s<t;++s){if(!b.$1(r.K(0,s)))return!1
if(t!==r.gu(r))throw A.d(A.a1(r))}return!0},
ad(a,b,c){var t=A.k(this)
return new A.a4(this,t.D(c).i("1(N.E)").a(b),t.i("@<N.E>").D(c).i("a4<1,2>"))}}
A.ca.prototype={
gc1(){var t=J.y(this.a),s=this.c
if(s==null||s>t)return t
return s},
gcf(){var t=J.y(this.a),s=this.b
if(s>t)return t
return s},
gu(a){var t,s=J.y(this.a),r=this.b
if(r>=s)return 0
t=this.c
if(t==null||t>=s)return s-r
return t-r},
K(a,b){var t=this,s=t.gcf()+b
if(b<0||s>=t.gc1())throw A.d(A.dQ(b,t.gu(0),t,null,"index"))
return J.hh(t.a,s)},
cP(a,b){var t,s,r,q=this,p=q.b,o=q.a,n=J.cv(o),m=n.gu(o),l=q.c
if(l!=null&&l<m)m=l
t=m-p
if(t<=0){o=q.$ti.c
return b?J.hy(0,o):J.hx(0,o)}s=A.T(t,n.K(o,p),b,q.$ti.c)
for(r=1;r<t;++r){B.a.m(s,r,n.K(o,p+r))
if(n.gu(o)<m)throw A.d(A.a1(q))}return s},
cO(a){return this.cP(0,!0)}}
A.ak.prototype={
gt(){var t=this.d
return t==null?this.$ti.c.a(t):t},
l(){var t,s=this,r=s.a,q=J.cv(r),p=q.gu(r)
if(s.b!==p)throw A.d(A.a1(r))
t=s.c
if(t>=p){s.d=null
return!1}s.d=q.K(r,t);++s.c
return!0},
$iM:1}
A.b2.prototype={
gv(a){return new A.c0(J.aw(this.a),this.b,A.k(this).i("c0<1,2>"))},
gu(a){return J.y(this.a)}}
A.bK.prototype={$iv:1}
A.c0.prototype={
l(){var t=this,s=t.b
if(s.l()){t.a=t.c.$1(s.gt())
return!0}t.a=null
return!1},
gt(){var t=this.a
return t==null?this.$ti.y[1].a(t):t},
$iM:1}
A.a4.prototype={
gu(a){return J.y(this.a)},
K(a,b){return this.b.$1(J.hh(this.a,b))}}
A.am.prototype={
gv(a){return new A.b6(J.aw(this.a),this.b,this.$ti.i("b6<1>"))}}
A.b6.prototype={
l(){var t,s
for(t=this.a,s=this.b;t.l();)if(s.$1(t.gt()))return!0
return!1},
gt(){return this.a.gt()},
$iM:1}
A.bL.prototype={
gv(a){return B.L},
gu(a){return 0},
ab(a,b){this.$ti.i("r(1)").a(b)
return!0}}
A.bM.prototype={
l(){return!1},
gt(){throw A.d(A.bU())},
$iM:1}
A.ai.prototype={
su(a,b){throw A.d(A.d4("Cannot change the length of a fixed-length list"))},
q(a,b){A.Y(a).i("ai.E").a(b)
throw A.d(A.d4("Cannot add to a fixed-length list"))}}
A.bd.prototype={$r:"+(1,2)",$s:1}
A.be.prototype={$r:"+(1,2,3)",$s:2}
A.bH.prototype={}
A.bG.prototype={
gH(a){return this.gu(this)===0},
n(a){return A.dZ(this)},
ga6(){return new A.av(this.cr(),A.k(this).i("av<w<1,2>>"))},
cr(){var t=this
return function(){var s=0,r=1,q=[],p,o,n,m,l
return function $async$ga6(a,b,c){if(b===1){q.push(c)
s=r}for(;;)switch(s){case 0:p=t.gO(),p=p.gv(p),o=A.k(t),n=o.y[1],o=o.i("w<1,2>")
case 2:if(!p.l()){s=3
break}m=p.gt()
l=t.h(0,m)
s=4
return a.b=new A.w(m,l==null?n.a(l):l,o),1
case 4:s=2
break
case 3:return 0
case 1:return a.c=q.at(-1),3}}}},
aj(a,b,c,d){var t=A.A(c,d)
this.G(0,new A.dy(this,A.k(this).D(c).D(d).i("w<1,2>(3,4)").a(b),t))
return t},
$iU:1}
A.dy.prototype={
$2(a,b){var t=A.k(this.a),s=this.b.$2(t.c.a(a),t.y[1].a(b))
this.c.m(0,s.a,s.b)},
$S(){return A.k(this.a).i("~(1,2)")}}
A.aY.prototype={
gu(a){return this.b.length},
gbc(){var t=this.$keys
if(t==null){t=Object.keys(this.a)
this.$keys=t}return t},
N(a){if(typeof a!="string")return!1
if("__proto__"===a)return!1
return this.a.hasOwnProperty(a)},
h(a,b){if(!this.N(b))return null
return this.b[this.a[b]]},
G(a,b){var t,s,r,q
this.$ti.i("~(1,2)").a(b)
t=this.gbc()
s=this.b
for(r=t.length,q=0;q<r;++q)b.$2(t[q],s[q])},
gO(){return new A.cg(this.gbc(),this.$ti.i("cg<1>"))}}
A.cg.prototype={
gu(a){return this.a.length},
gv(a){var t=this.a
return new A.b9(t,t.length,this.$ti.i("b9<1>"))}}
A.b9.prototype={
gt(){var t=this.d
return t==null?this.$ti.c.a(t):t},
l(){var t=this,s=t.c
if(s>=t.b){t.d=null
return!1}t.d=t.a[s]
t.c=s+1
return!0},
$iM:1}
A.bI.prototype={
q(a,b){A.k(this).c.a(b)
A.hr()},
aV(a,b){A.hr()}}
A.bJ.prototype={
gu(a){return this.b},
gv(a){var t,s=this,r=s.$keys
if(r==null){r=Object.keys(s.a)
s.$keys=r}t=r
return new A.b9(t,t.length,s.$ti.i("b9<1>"))}}
A.cP.prototype={
S(a,b){if(b==null)return!1
return b instanceof A.bm&&this.a.S(0,b.a)&&A.h9(this)===A.h9(b)},
gE(a){return A.fV(this.a,A.h9(this),B.p,B.p)},
n(a){var t=B.a.aS([A.aI(this.$ti.c)],", ")
return this.a.n(0)+" with "+("<"+t+">")}}
A.bm.prototype={
$2(a,b){return this.a.$1$2(a,b,this.$ti.y[0])},
$S(){return A.kF(A.fl(this.a),this.$ti)}}
A.e1.prototype={
$0(){return B.n.cu(1000*this.a.now())},
$S:9}
A.c7.prototype={}
A.ea.prototype={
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
n(a){return"Null check operator used on a null value"}}
A.cS.prototype={
n(a){var t,s=this,r="NoSuchMethodError: method not found: '",q=s.b
if(q==null)return"NoSuchMethodError: "+s.a
t=s.c
if(t==null)return r+q+"' ("+s.a+")"
return r+q+"' on '"+t+"' ("+s.a+")"}}
A.d3.prototype={
n(a){var t=this.a
return t.length===0?"Error":"Error: "+t}}
A.e0.prototype={
n(a){return"Throw of null ('"+(this.a===null?"null":"undefined")+"' from JavaScript)"}}
A.a0.prototype={
n(a){var t=this.constructor,s=t==null?null:t.name
return"Closure '"+A.iv(s==null?"unknown":s)+"'"},
$iax:1,
gcT(){return this},
$C:"$1",
$R:1,
$D:null}
A.cB.prototype={$C:"$0",$R:0}
A.cC.prototype={$C:"$2",$R:2}
A.d1.prototype={}
A.d0.prototype={
n(a){var t=this.$static_name
if(t==null)return"Closure of unknown static method"
return"Closure '"+A.iv(t)+"'"}}
A.bk.prototype={
S(a,b){if(b==null)return!1
if(this===b)return!0
if(!(b instanceof A.bk))return!1
return this.$_target===b.$_target&&this.a===b.a},
gE(a){return(A.is(this.a)^A.cW(this.$_target))>>>0},
n(a){return"Closure '"+this.$_name+"' of "+("Instance of '"+A.cX(this.a)+"'")}}
A.cY.prototype={
n(a){return"RuntimeError: "+this.a}}
A.aB.prototype={
gu(a){return this.a},
gH(a){return this.a===0},
gO(){return new A.a3(this,A.k(this).i("a3<1>"))},
ga6(){return new A.a2(this,A.k(this).i("a2<1,2>"))},
N(a){var t,s
if(typeof a=="string"){t=this.b
if(t==null)return!1
return t[a]!=null}else if(typeof a=="number"&&(a&0x3fffffff)===a){s=this.c
if(s==null)return!1
return s[a]!=null}else return this.cw(a)},
cw(a){var t=this.d
if(t==null)return!1
return this.aP(t[this.aO(a)],a)>=0},
B(a,b){A.k(this).i("U<1,2>").a(b).G(0,new A.dS(this))},
h(a,b){var t,s,r,q,p=null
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
t=r[this.aO(a)]
s=this.aP(t,a)
if(s<0)return null
return t[s].b},
m(a,b,c){var t,s,r=this,q=A.k(r)
q.c.a(b)
q.y[1].a(c)
if(typeof b=="string"){t=r.b
r.b6(t==null?r.b=r.aF():t,b,c)}else if(typeof b=="number"&&(b&0x3fffffff)===b){s=r.c
r.b6(s==null?r.c=r.aF():s,b,c)}else r.cA(b,c)},
cA(a,b){var t,s,r,q,p=this,o=A.k(p)
o.c.a(a)
o.y[1].a(b)
t=p.d
if(t==null)t=p.d=p.aF()
s=p.aO(a)
r=t[s]
if(r==null)t[s]=[p.ap(a,b)]
else{q=p.aP(r,a)
if(q>=0)r[q].b=b
else r.push(p.ap(a,b))}},
ak(a,b){var t,s,r=this,q=A.k(r)
q.c.a(a)
q.i("2()").a(b)
if(r.N(a)){t=r.h(0,a)
return t==null?q.y[1].a(t):t}s=b.$0()
r.m(0,a,s)
return s},
bu(a){var t=this
if(t.a>0){t.b=t.c=t.d=t.e=t.f=null
t.a=0
t.b7()}},
G(a,b){var t,s,r=this
A.k(r).i("~(1,2)").a(b)
t=r.e
s=r.r
while(t!=null){b.$2(t.a,t.b)
if(s!==r.r)throw A.d(A.a1(r))
t=t.c}},
b6(a,b,c){var t,s=A.k(this)
s.c.a(b)
s.y[1].a(c)
t=a[b]
if(t==null)a[b]=this.ap(b,c)
else t.b=c},
b7(){this.r=this.r+1&1073741823},
ap(a,b){var t=this,s=A.k(t),r=new A.dW(s.c.a(a),s.y[1].a(b))
if(t.e==null)t.e=t.f=r
else t.f=t.f.c=r;++t.a
t.b7()
return r},
aO(a){return J.ae(a)&1073741823},
aP(a,b){var t,s
if(a==null)return-1
t=a.length
for(s=0;s<t;++s)if(J.I(a[s].a,b))return s
return-1},
n(a){return A.dZ(this)},
aF(){var t=Object.create(null)
t["<non-identifier-key>"]=t
delete t["<non-identifier-key>"]
return t},
$ihB:1}
A.dS.prototype={
$2(a,b){var t=this.a,s=A.k(t)
t.m(0,s.c.a(a),s.y[1].a(b))},
$S(){return A.k(this.a).i("~(1,2)")}}
A.dW.prototype={}
A.a3.prototype={
gu(a){return this.a.a},
gH(a){return this.a.a===0},
gv(a){var t=this.a
return new A.at(t,t.r,t.e,this.$ti.i("at<1>"))}}
A.at.prototype={
gt(){return this.d},
l(){var t,s=this,r=s.a
if(s.b!==r.r)throw A.d(A.a1(r))
t=s.c
if(t==null){s.d=null
return!1}else{s.d=t.a
s.c=t.c
return!0}},
$iM:1}
A.aj.prototype={
gu(a){return this.a.a},
gv(a){var t=this.a
return new A.S(t,t.r,t.e,this.$ti.i("S<1>"))}}
A.S.prototype={
gt(){return this.d},
l(){var t,s=this,r=s.a
if(s.b!==r.r)throw A.d(A.a1(r))
t=s.c
if(t==null){s.d=null
return!1}else{s.d=t.b
s.c=t.c
return!0}},
$iM:1}
A.a2.prototype={
gu(a){return this.a.a},
gv(a){var t=this.a
return new A.c_(t,t.r,t.e,this.$ti.i("c_<1,2>"))}}
A.c_.prototype={
gt(){var t=this.d
t.toString
return t},
l(){var t,s=this,r=s.a
if(s.b!==r.r)throw A.d(A.a1(r))
t=s.c
if(t==null){s.d=null
return!1}else{s.d=new A.w(t.a,t.b,s.$ti.i("w<1,2>"))
s.c=t.c
return!0}},
$iM:1}
A.fo.prototype={
$1(a){return this.a(a)},
$S:5}
A.fp.prototype={
$2(a,b){return this.a(a,b)},
$S:36}
A.fq.prototype={
$1(a){return this.a(A.G(a))},
$S:15}
A.aG.prototype={
n(a){return this.bp(!1)},
bp(a){var t,s,r,q,p,o=this.c2(),n=this.aD(),m=(a?"Record ":"")+"("
for(t=o.length,s="",r=0;r<t;++r,s=", "){m+=s
q=o[r]
if(typeof q=="string")m=m+q+": "
if(!(r<n.length))return A.a(n,r)
p=n[r]
m=a?m+A.hH(p):m+A.m(p)}m+=")"
return m.charCodeAt(0)==0?m:m},
c2(){var t,s=this.$s
while($.eL.length<=s)B.a.q($.eL,null)
t=$.eL[s]
if(t==null){t=this.c_()
B.a.m($.eL,s,t)}return t},
c_(){var t,s,r,q=this.$r,p=q.indexOf("("),o=q.substring(1,p),n=q.substring(p),m=n==="()"?0:n.replace(/[^,]/g,"").length+1,l=u.K,k=J.aL(m,l)
for(t=0;t<m;++t)k[t]=t
if(o!==""){s=o.split(",")
t=s.length
for(r=m;t>0;){--r;--t
B.a.m(k,r,s[t])}}return A.x(k,l)}}
A.bx.prototype={
aD(){return[this.a,this.b]},
S(a,b){if(b==null)return!1
return b instanceof A.bx&&this.$s===b.$s&&J.I(this.a,b.a)&&J.I(this.b,b.b)},
gE(a){return A.fV(this.$s,this.a,this.b,B.p)}}
A.by.prototype={
aD(){return[this.a,this.b,this.c]},
S(a,b){var t=this
if(b==null)return!1
return b instanceof A.by&&t.$s===b.$s&&J.I(t.a,b.a)&&J.I(t.b,b.b)&&J.I(t.c,b.c)},
gE(a){var t=this
return A.fV(t.$s,t.a,t.b,t.c)}}
A.bv.prototype={
gR(a){return B.ac},
$ia5:1}
A.c3.prototype={
c3(a,b,c,d){var t=A.aC(b,0,c,d,null)
throw A.d(t)},
ba(a,b,c,d){if(b>>>0!==b||b>c)this.c3(a,b,c,d)}}
A.au.prototype={
gu(a){return a.length},
bk(a,b,c,d,e){var t,s,r=a.length
this.ba(a,b,r,"start")
this.ba(a,c,r,"end")
if(b>c)throw A.d(A.aC(b,0,c,null,null))
t=c-b
s=d.length
if(s-e<t)throw A.d(A.aD("Not enough elements"))
if(e!==0||s!==t)d=d.subarray(e,e+t)
a.set(d,b)},
$ias:1,
$ibp:1}
A.b3.prototype={
h(a,b){A.t(b)
A.h2(b,a,a.length)
return a[b]},
m(a,b,c){A.ao(c)
a.$flags&2&&A.q(a)
A.h2(b,a,a.length)
a[b]=c},
an(a,b,c,d){u.l.a(d)
a.$flags&2&&A.q(a,5)
if(u.d4.b(d)){this.bk(a,b,c,d,0)
return}this.b3(a,b,c,d,0)},
$iv:1,
$ih:1,
$if:1}
A.b4.prototype={
an(a,b,c,d){u.hb.a(d)
a.$flags&2&&A.q(a,5)
if(u.eB.b(d)){this.bk(a,b,c,d,0)
return}this.b3(a,b,c,d,0)},
$iv:1,
$ih:1,
$if:1}
A.c1.prototype={
gR(a){return B.ad},
$ia5:1,
$iR:1}
A.c2.prototype={
gR(a){return B.ae},
h(a,b){A.t(b)
A.h2(b,a,a.length)
return a[b]},
$ia5:1,
$ifR:1}
A.ch.prototype={}
A.ci.prototype={}
A.cj.prototype={}
A.ck.prototype={}
A.al.prototype={
i(a){return A.cs(v.typeUniverse,this,a)},
D(a){return A.hX(v.typeUniverse,this,a)}}
A.d8.prototype={}
A.f6.prototype={
n(a){return A.a6(this.a,null)}}
A.d7.prototype={
n(a){return this.a}}
A.bA.prototype={}
A.bg.prototype={
gt(){var t=this.b
return t==null?this.$ti.c.a(t):t},
cc(a,b){var t,s,r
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
p.d=null}r=p.cc(n,o)
if(1===r)return!0
if(0===r){p.b=null
q=p.e
if(q==null||q.length===0){p.a=A.hS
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
p.a=A.hS
throw o
return!1}if(0>=q.length)return A.a(q,-1)
p.a=q.pop()
n=1
continue}throw A.d(A.aD("sync*"))}return!1},
aK(a){var t,s,r=this
if(a instanceof A.av){t=a.a()
s=r.e
if(s==null)s=r.e=[]
B.a.q(s,r.a)
r.a=t
return 2}else{r.d=J.aw(a)
return 2}},
$iM:1}
A.av.prototype={
gv(a){return new A.bg(this.a(),this.$ti.i("bg<1>"))}}
A.ba.prototype={
gv(a){var t=this,s=new A.bb(t,t.r,A.k(t).i("bb<1>"))
s.c=t.e
return s},
gu(a){return this.a},
X(a,b){var t
if((b&1073741823)===b){t=this.c
if(t==null)return!1
return u.g.a(t[b])!=null}else return this.c0(b)},
c0(a){var t=this.d
if(t==null)return!1
return this.aC(t[this.au(a)],a)>=0},
q(a,b){var t,s,r=this
A.k(r).c.a(b)
if(typeof b=="string"&&b!=="__proto__"){t=r.b
return r.b8(t==null?r.b=A.fZ():t,b)}else if(typeof b=="number"&&(b&1073741823)===b){s=r.c
return r.b8(s==null?r.c=A.fZ():s,b)}else return r.bU(b)},
bU(a){var t,s,r,q=this
A.k(q).c.a(a)
t=q.d
if(t==null)t=q.d=A.fZ()
s=q.au(a)
r=t[s]
if(r==null)t[s]=[q.aG(a)]
else{if(q.aC(r,a)>=0)return!1
r.push(q.aG(a))}return!0},
aV(a,b){var t=this
if(typeof b=="string"&&b!=="__proto__")return t.bj(t.b,b)
else if(typeof b=="number"&&(b&1073741823)===b)return t.bj(t.c,b)
else return t.ca(b)},
ca(a){var t,s,r,q,p=this,o=p.d
if(o==null)return!1
t=p.au(a)
s=o[t]
r=p.aC(s,a)
if(r<0)return!1
q=s.splice(r,1)[0]
if(0===s.length)delete o[t]
p.br(q)
return!0},
b8(a,b){A.k(this).c.a(b)
if(u.g.a(a[b])!=null)return!1
a[b]=this.aG(b)
return!0},
bj(a,b){var t
if(a==null)return!1
t=u.g.a(a[b])
if(t==null)return!1
this.br(t)
delete a[b]
return!0},
be(){this.r=this.r+1&1073741823},
aG(a){var t,s=this,r=new A.db(A.k(s).c.a(a))
if(s.e==null)s.e=s.f=r
else{t=s.f
t.toString
r.c=t
s.f=t.b=r}++s.a
s.be()
return r},
br(a){var t=this,s=a.c,r=a.b
if(s==null)t.e=r
else s.b=r
if(r==null)t.f=s
else r.c=s;--t.a
t.be()},
au(a){return J.ae(a)&1073741823},
aC(a,b){var t,s
if(a==null)return-1
t=a.length
for(s=0;s<t;++s)if(J.I(a[s].a,b))return s
return-1}}
A.db.prototype={}
A.bb.prototype={
gt(){var t=this.d
return t==null?this.$ti.c.a(t):t},
l(){var t=this,s=t.c,r=t.a
if(t.b!==r.r)throw A.d(A.a1(r))
else if(s==null){t.d=null
return!1}else{t.d=t.$ti.i("1?").a(s.a)
t.c=s.b
return!0}},
$iM:1}
A.dX.prototype={
$2(a,b){this.a.m(0,this.b.a(a),this.c.a(b))},
$S:28}
A.H.prototype={
gv(a){return new A.ak(a,a.length,A.Y(a).i("ak<H.E>"))},
K(a,b){if(!(b>=0&&b<a.length))return A.a(a,b)
return a[b]},
gH(a){return a.length===0},
gbz(a){return a.length!==0},
gai(a){var t,s=a.length
if(s===0)throw A.d(A.bU())
t=s-1
if(!(t>=0))return A.a(a,t)
return a[t]},
ab(a,b){var t,s,r
A.Y(a).i("r(H.E)").a(b)
t=a.length
for(s=t,r=0;r<t;++r){if(!(r<s))return A.a(a,r)
if(!b.$1(a[r]))return!1
s=a.length
if(t!==s)throw A.d(A.a1(a))}return!0},
W(a,b){var t,s,r
A.Y(a).i("r(H.E)").a(b)
t=a.length
for(s=t,r=0;r<t;++r){if(!(r<s))return A.a(a,r)
if(b.$1(a[r]))return!0
s=a.length
if(t!==s)throw A.d(A.a1(a))}return!1},
ad(a,b,c){var t=A.Y(a)
return new A.a4(a,t.D(c).i("1(H.E)").a(b),t.i("@<H.E>").D(c).i("a4<1,2>"))},
ac(a,b,c,d){var t,s,r,q
d.a(b)
A.Y(a).D(d).i("1(1,H.E)").a(c)
t=a.length
for(s=t,r=b,q=0;q<t;++q){if(!(q<s))return A.a(a,q)
r=c.$2(r,a[q])
s=a.length
if(t!==s)throw A.d(A.a1(a))}return r},
I(a,b){return A.cb(a,0,A.dk(b,"count",u.S),A.Y(a).i("H.E"))},
q(a,b){var t
A.Y(a).i("H.E").a(b)
t=a.length
this.su(a,t+1)
if(!(t<a.length))return A.a(a,t)
a[t]=b},
a1(a,b,c,d){var t,s
A.Y(a).i("H.E?").a(d)
t=a.length
A.fW(b,c,t)
for(s=b;s<c;++s){if(!(s<t))return A.a(a,s)
a[s]=d}},
aY(a,b,c,d,e){var t,s,r,q,p,o
A.Y(a).i("h<H.E>").a(d)
t=a.length
A.fW(b,c,t)
s=c-b
if(s===0)return
A.e4(e,"skipCount")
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
an(a,b,c,d){return this.aY(a,b,c,d,0)},
L(a,b,c){A.Y(a).i("h<H.E>").a(c)
this.an(a,b,b+c.length,c)},
n(a){return A.fS(a,"[","]")}}
A.F.prototype={
G(a,b){var t,s,r,q=A.k(this)
q.i("~(F.K,F.V)").a(b)
for(t=this.gO(),t=t.gv(t),q=q.i("F.V");t.l();){s=t.gt()
r=this.h(0,s)
b.$2(s,r==null?q.a(r):r)}},
ga6(){return this.gO().ad(0,new A.dY(this),A.k(this).i("w<F.K,F.V>"))},
aj(a,b,c,d){var t,s,r,q,p,o=A.k(this)
o.D(c).D(d).i("w<1,2>(F.K,F.V)").a(b)
t=A.A(c,d)
for(s=this.gO(),s=s.gv(s),o=o.i("F.V");s.l();){r=s.gt()
q=this.h(0,r)
p=b.$2(r,q==null?o.a(q):q)
t.m(0,p.a,p.b)}return t},
gu(a){var t=this.gO()
return t.gu(t)},
gH(a){var t=this.gO()
return t.gH(t)},
n(a){return A.dZ(this)},
$iU:1}
A.dY.prototype={
$1(a){var t=this.a,s=A.k(t)
s.i("F.K").a(a)
t=t.h(0,a)
if(t==null)t=s.i("F.V").a(t)
return new A.w(a,t,s.i("w<F.K,F.V>"))},
$S(){return A.k(this.a).i("w<F.K,F.V>(F.K)")}}
A.e_.prototype={
$2(a,b){var t,s=this.a
if(!s.a)this.b.a+=", "
s.a=!1
s=this.b
t=A.m(a)
s.a=(s.a+=t)+": "
t=A.m(b)
s.a+=t},
$S:6}
A.ct.prototype={}
A.bu.prototype={
h(a,b){return this.a.h(0,b)},
G(a,b){this.a.G(0,this.$ti.i("~(1,2)").a(b))},
gH(a){return this.a.a===0},
gu(a){return this.a.a},
n(a){return A.dZ(this.a)},
ga6(){var t=this.a
return new A.a2(t,A.k(t).i("a2<1,2>"))},
aj(a,b,c,d){return this.a.aj(0,this.$ti.D(c).D(d).i("w<1,2>(3,4)").a(b),c,d)},
$iU:1}
A.cd.prototype={}
A.aR.prototype={
B(a,b){var t
for(t=J.aw(A.k(this).i("h<1>").a(b));t.l();)this.q(0,t.gt())},
cM(a){var t
for(t=J.aw(a);t.l();)this.aV(0,t.gt())},
n(a){return A.fS(this,"{","}")},
$iv:1,
$ih:1,
$iaQ:1}
A.cm.prototype={}
A.bB.prototype={}
A.d9.prototype={
h(a,b){var t,s=this.b
if(s==null)return this.c.h(0,b)
else if(typeof b!="string")return null
else{t=s[b]
return typeof t=="undefined"?this.c9(b):t}},
gu(a){return this.b==null?this.c.a:this.ae().length},
gH(a){return this.gu(0)===0},
gO(){if(this.b==null){var t=this.c
return new A.a3(t,A.k(t).i("a3<1>"))}return new A.da(this)},
G(a,b){var t,s,r,q,p=this
u.cA.a(b)
if(p.b==null)return p.c.G(0,b)
t=p.ae()
for(s=0;s<t.length;++s){r=t[s]
q=p.b[r]
if(typeof q=="undefined"){q=A.fa(p.a[r])
p.b[r]=q}b.$2(r,q)
if(t!==p.c)throw A.d(A.a1(p))}},
ae(){var t=u.bM.a(this.c)
if(t==null)t=this.c=A.b(Object.keys(this.a),u.s)
return t},
c9(a){var t
if(!Object.prototype.hasOwnProperty.call(this.a,a))return null
t=A.fa(this.a[a])
return this.b[a]=t}}
A.da.prototype={
gu(a){return this.a.gu(0)},
K(a,b){var t=this.a
if(t.b==null)t=t.gO().K(0,b)
else{t=t.ae()
if(!(b>=0&&b<t.length))return A.a(t,b)
t=t[b]}return t},
gv(a){var t=this.a
if(t.b==null){t=t.gO()
t=t.gv(t)}else{t=t.ae()
t=new J.aX(t,t.length,A.D(t).i("aX<1>"))}return t}}
A.cD.prototype={}
A.cF.prototype={}
A.bZ.prototype={
n(a){var t=A.cH(this.a)
return(this.b!=null?"Converting object to an encodable object failed:":"Converting object did not return an encodable object:")+" "+t}}
A.cT.prototype={
n(a){return"Cyclic error in JSON stringify"}}
A.dT.prototype={
bv(a,b){var t=A.kc(a,this.gcn().a)
return t},
U(a,b){var t=A.jk(a,this.gcq().b,null)
return t},
gcq(){return B.a9},
gcn(){return B.a8}}
A.dV.prototype={}
A.dU.prototype={}
A.eH.prototype={
bH(a){var t,s,r,q,p,o,n=a.length
for(t=this.c,s=0,r=0;r<n;++r){q=a.charCodeAt(r)
if(q>92){if(q>=55296){p=q&64512
if(p===55296){o=r+1
o=!(o<n&&(a.charCodeAt(o)&64512)===56320)}else o=!1
if(!o)if(p===56320){p=r-1
p=!(p>=0&&(a.charCodeAt(p)&64512)===55296)}else p=!1
else p=!0
if(p){if(r>s)t.a+=B.i.a8(a,s,r)
s=r+1
p=A.W(92)
t.a+=p
p=A.W(117)
t.a+=p
p=A.W(100)
t.a+=p
p=q>>>8&15
p=A.W(p<10?48+p:87+p)
t.a+=p
p=q>>>4&15
p=A.W(p<10?48+p:87+p)
t.a+=p
p=q&15
p=A.W(p<10?48+p:87+p)
t.a+=p}}continue}if(q<32){if(r>s)t.a+=B.i.a8(a,s,r)
s=r+1
p=A.W(92)
t.a+=p
switch(q){case 8:p=A.W(98)
t.a+=p
break
case 9:p=A.W(116)
t.a+=p
break
case 10:p=A.W(110)
t.a+=p
break
case 12:p=A.W(102)
t.a+=p
break
case 13:p=A.W(114)
t.a+=p
break
default:p=A.W(117)
t.a+=p
p=A.W(48)
t.a=(t.a+=p)+p
p=q>>>4&15
p=A.W(p<10?48+p:87+p)
t.a+=p
p=q&15
p=A.W(p<10?48+p:87+p)
t.a+=p
break}}else if(q===34||q===92){if(r>s)t.a+=B.i.a8(a,s,r)
s=r+1
p=A.W(92)
t.a+=p
p=A.W(q)
t.a+=p}}if(s===0)t.a+=a
else if(s<n)t.a+=B.i.a8(a,s,n)},
ar(a){var t,s,r,q
for(t=this.a,s=t.length,r=0;r<s;++r){q=t[r]
if(a==null?q==null:a===q)throw A.d(new A.cT(a,null))}B.a.q(t,a)},
al(a){var t,s,r,q,p=this
if(p.bG(a))return
p.ar(a)
try{t=p.b.$1(a)
if(!p.bG(t)){r=A.hz(a,null,p.gbh())
throw A.d(r)}r=p.a
if(0>=r.length)return A.a(r,-1)
r.pop()}catch(q){s=A.cx(q)
r=A.hz(a,s,p.gbh())
throw A.d(r)}},
bG(a){var t,s,r=this
if(typeof a=="number"){if(!isFinite(a))return!1
r.c.a+=B.n.n(a)
return!0}else if(a===!0){r.c.a+="true"
return!0}else if(a===!1){r.c.a+="false"
return!0}else if(a==null){r.c.a+="null"
return!0}else if(typeof a=="string"){t=r.c
t.a+='"'
r.bH(a)
t.a+='"'
return!0}else if(u.j.b(a)){r.ar(a)
r.cR(a)
t=r.a
if(0>=t.length)return A.a(t,-1)
t.pop()
return!0}else if(u.eO.b(a)){r.ar(a)
s=r.cS(a)
t=r.a
if(0>=t.length)return A.a(t,-1)
t.pop()
return s}else return!1},
cR(a){var t,s=this.c
s.a+="["
if(J.iM(a)){if(0>=a.length)return A.a(a,0)
this.al(a[0])
for(t=1;t<a.length;++t){s.a+=","
this.al(a[t])}}s.a+="]"},
cS(a){var t,s,r,q,p,o,n=this,m={}
if(a.gH(a)){n.c.a+="{}"
return!0}t=a.gu(a)*2
s=A.T(t,null,!1,u.X)
r=m.a=0
m.b=!0
a.G(0,new A.eI(m,s))
if(!m.b)return!1
q=n.c
q.a+="{"
for(p='"';r<t;r+=2,p=',"'){q.a+=p
n.bH(A.G(s[r]))
q.a+='":'
o=r+1
if(!(o<t))return A.a(s,o)
n.al(s[o])}q.a+="}"
return!0}}
A.eI.prototype={
$2(a,b){var t,s
if(typeof a!="string")this.a.b=!1
t=this.b
s=this.a
B.a.m(t,s.a++,a)
B.a.m(t,s.a++,b)},
$S:6}
A.eG.prototype={
gbh(){var t=this.c.a
return t.charCodeAt(0)==0?t:t}}
A.aZ.prototype={
S(a,b){if(b==null)return!1
return b instanceof A.aZ&&this.a===b.a},
gE(a){return B.f.gE(this.a)},
T(a,b){return B.f.T(this.a,u.d.a(b).a)},
n(a){var t,s,r,q,p,o=this.a,n=B.f.a5(o,36e8),m=o%36e8
if(o<0){n=0-n
o=0-m
t="-"}else{o=m
t=""}s=B.f.a5(o,6e7)
o%=6e7
r=s<10?"0":""
q=B.f.a5(o,1e6)
p=q<10?"0":""
return t+n+":"+r+s+":"+p+q+"."+B.i.cG(B.f.n(o%1e6),6,"0")},
$iah:1}
A.eD.prototype={
n(a){return this.az()}}
A.E.prototype={}
A.cz.prototype={
n(a){var t=this.a
if(t!=null)return"Assertion failed: "+A.cH(t)
return"Assertion failed"}}
A.cc.prototype={}
A.ap.prototype={
gaB(){return"Invalid argument"+(!this.a?"(s)":"")},
gaA(){return""},
n(a){var t=this,s=t.c,r=s==null?"":" ("+s+")",q=t.d,p=q==null?"":": "+A.m(q),o=t.gaB()+r+p
if(!t.a)return o
return o+t.gaA()+": "+A.cH(t.gaQ())},
gaQ(){return this.b}}
A.c6.prototype={
gaQ(){return A.i1(this.b)},
gaB(){return"RangeError"},
gaA(){var t,s=this.e,r=this.f
if(s==null)t=r!=null?": Not less than or equal to "+A.m(r):""
else if(r==null)t=": Not greater than or equal to "+A.m(s)
else if(r>s)t=": Not in inclusive range "+A.m(s)+".."+A.m(r)
else t=r<s?": Valid value range is empty":": Only valid value is "+A.m(s)
return t}}
A.bT.prototype={
gaQ(){return A.t(this.b)},
gaB(){return"RangeError"},
gaA(){if(A.t(this.b)<0)return": index must not be negative"
var t=this.f
if(t===0)return": no indices are valid"
return": index should be less than "+t},
gu(a){return this.f}}
A.ce.prototype={
n(a){return"Unsupported operation: "+this.a}}
A.d2.prototype={
n(a){return"UnimplementedError: "+this.a}}
A.c9.prototype={
n(a){return"Bad state: "+this.a}}
A.cE.prototype={
n(a){var t=this.a
if(t==null)return"Concurrent modification during iteration."
return"Concurrent modification during iteration: "+A.cH(t)+"."}}
A.cU.prototype={
n(a){return"Out of Memory"},
$iE:1}
A.c8.prototype={
n(a){return"Stack Overflow"},
$iE:1}
A.eE.prototype={
n(a){return"Exception: "+this.a}}
A.cK.prototype={
n(a){var t=this.a,s=""!==t?"FormatException: "+t:"FormatException"
return s}}
A.h.prototype={
ad(a,b,c){var t=A.k(this)
return A.j9(this,t.D(c).i("1(h.E)").a(b),t.i("h.E"),c)},
cL(a,b){var t,s
A.k(this).i("h.E(h.E,h.E)").a(b)
t=this.gv(this)
if(!t.l())throw A.d(A.bU())
s=t.gt()
while(t.l())s=b.$2(s,t.gt())
return s},
aS(a,b){var t,s,r=this.gv(this)
if(!r.l())return""
t=J.aW(r.gt())
if(!r.l())return t
if(b.length===0){s=t
do s+=J.aW(r.gt())
while(r.l())}else{s=t
do s=s+b+J.aW(r.gt())
while(r.l())}return s.charCodeAt(0)==0?s:s},
gu(a){var t,s=this.gv(this)
for(t=0;s.l();)++t
return t},
K(a,b){var t,s
A.e4(b,"index")
t=this.gv(this)
for(s=b;t.l();){if(s===0)return t.gt();--s}throw A.d(A.dQ(b,b-s,this,null,"index"))},
n(a){return A.j3(this,"(",")")}}
A.cf.prototype={
K(a,b){var t=this.a
if(0>b||b>=t)A.n(A.dQ(b,t,this,null,"index"))
return this.b.$1(b)},
gu(a){return this.a}}
A.w.prototype={
n(a){return"MapEntry("+A.m(this.a)+": "+A.m(this.b)+")"}}
A.c4.prototype={
gE(a){return A.B.prototype.gE.call(this,0)},
n(a){return"null"}}
A.B.prototype={$iB:1,
S(a,b){return this===b},
gE(a){return A.cW(this)},
n(a){return"Instance of '"+A.cX(this)+"'"},
gR(a){return A.kz(this)},
toString(){return this.n(this)}}
A.e9.prototype={
gbx(){var t,s=this.b
if(s==null)s=$.e3.$0()
t=s-this.a
if($.hf()===1e6)return t
return t*1000}}
A.bw.prototype={
gu(a){return this.a.length},
n(a){var t=this.a
return t.charCodeAt(0)==0?t:t},
$ijg:1}
A.cJ.prototype={
h(a,b){var t=!0
if(typeof b!="number")t=typeof b=="string"
if(t)A.ht(b)
return this.a.get(b)},
n(a){return"Expando:"+this.b}}
A.o.prototype={
a9(a){var t
if(typeof a=="number"){t=this.b.length
if(t===0)t=$.ad()
else t=new Float64Array(t)
return new A.o(a,t)}if(!(a instanceof A.o)||a.b.length!==this.b.length)throw A.d(A.u("Dual operands must have the same local dimension.",null))
return a},
bq(a,b){var t,s,r,q,p,o=this.b,n=o.length
if(n===0)t=$.ad()
else t=new Float64Array(n)
for(s=t.length,r=t.$flags|0,q=0;q<s;++q){if(!(q<n))return A.a(o,q)
p=o[q]
p=p===0?0:b*p
r&2&&A.q(t)
t[q]=p}return new A.o(a,t)},
k(a,b){var t,s,r,q,p,o,n,m,l=this.a9(b),k=this.b,j=k.length
if(j===0)t=$.ad()
else t=new Float64Array(j)
for(s=t.length,r=l.b,q=r.length,p=t.$flags|0,o=0;o<s;++o){if(!(o<j))return A.a(k,o)
n=k[o]
if(!(o<q))return A.a(r,o)
m=r[o]
p&2&&A.q(t)
t[o]=n+m}return new A.o(this.a+l.a,t)},
p(a,b){var t,s,r,q,p,o,n,m,l=this.a9(b),k=this.b,j=k.length
if(j===0)t=$.ad()
else t=new Float64Array(j)
for(s=t.length,r=l.b,q=r.length,p=t.$flags|0,o=0;o<s;++o){if(!(o<j))return A.a(k,o)
n=k[o]
if(!(o<q))return A.a(r,o)
m=r[o]
p&2&&A.q(t)
t[o]=n-m}return new A.o(this.a-l.a,t)},
j(a,b){var t,s,r,q,p,o,n,m,l,k,j=this.a9(b),i=this.b,h=i.length
if(h===0)t=$.ad()
else t=new Float64Array(h)
for(s=t.length,r=j.a,q=this.a,p=j.b,o=p.length,n=t.$flags|0,m=0;m<s;++m){if(!(m<h))return A.a(i,m)
l=i[m]
if(!(m<o))return A.a(p,m)
k=p[m]
n&2&&A.q(t)
t[m]=l*r+q*k}return new A.o(q*r,t)},
aW(a,b){var t,s,r,q,p,o,n,m,l=this.a9(b),k=l.a,j=this.a/k,i=this.b,h=i.length
if(h===0)t=$.ad()
else t=new Float64Array(h)
for(s=t.length,r=l.b,q=r.length,p=t.$flags|0,o=0;o<s;++o){if(!(o<h))return A.a(i,o)
n=i[o]
if(!(o<q))return A.a(r,o)
m=r[o]
p&2&&A.q(t)
t[o]=(n-j*m)/k}return new A.o(j,t)},
aL(a1){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b=this.a9(a1),a=this.b,a0=a.length
if(a0===0)t=$.ad()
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
bD(a){var t,s=this
if(a===0){t=s.b.length
if(t===0)t=$.ad()
else t=new Float64Array(t)
return new A.o(1,t)}if(a===1)return s
t=s.a
return s.bq(Math.pow(t,a),a*Math.pow(t,a-1))},
n(a){return"Dual("+A.m(this.a)+", "+A.m(this.b)+")"}}
A.e6.prototype={
bQ(a,b,c,d,e){var t,s,r,q,p=this,o=p.a,n=!0,m=p.c,l=m.length
if(l===o+1){t=p.e.length
if(p.d.length===t){if(0>=l)return A.a(m,0)
n=m[0]!==0||B.E.gai(m)!==t}}if(n)throw A.d(A.u("Invalid sparse Jacobian dimensions.",null))
for(n=p.c,m=n.length,s=0;s<o;){if(!(s<m))return A.a(n,s)
l=n[s];++s
if(!(s<m))return A.a(n,s)
if(l>n[s])throw A.d(A.u("Sparse row offsets must be nondecreasing.",null))}for(o=p.d,n=o.length,m=p.b,r=0;r<n;++r){q=o[r]
if(q<0||q>=m)throw A.d(A.u("Sparse Jacobian column out of range.",null))}},
a2(a,b){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e=this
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
Z(a,b){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c=this
B.d.a1(b,0,c.b,0)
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
bB(a){var t,s,r,q,p,o,n,m,l,k
B.d.a1(a,0,this.b,0)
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
A.aq.prototype={
az(){return"GeometryLinearStatus."+this.b}}
A.Q.prototype={}
A.cG.prototype={
a7(a8,a9,b0,b1,b2,b3,b4){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1,a2,a3,a4,a5,a6,a7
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
p[m]=l}a1=A.h3(p,r,t,o,1e-14,b4,b2)
if(a1.c)return new A.Q(B.m,new Float64Array(t),a1.a,1/0)
if(a1.e)return new A.Q(B.l,new Float64Array(t),a1.a,1/0)
if(!a1.d||a1.a<t)return new A.Q(B.c,new Float64Array(t),a1.a,1/0)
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
a6[n]=m}a7=A.di(a8,a9,b1,b0,a6,null)
return new A.Q(isFinite(a7)&&a7<=Math.max(b3,1e-10)?B.e:B.c,a6,t,a7)},
$ibl:1}
A.cZ.prototype={
a7(a5,a6,a7,a8,a9,b0,b1){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1,a2,a3,a4
u.F.a(b1)
t=a5.b
s=new Float64Array(t)
r=new Float64Array(t)
a5.Z(a6,r)
for(q=0;q<t;++q){p=r[q]
if(!(q<t))return A.a(r,q)
r[q]=-p}o=A.X(r)
if(!isFinite(o))return new A.Q(B.c,s,0,1/0)
if(o===0)return new A.Q(B.e,s,0,0)
n=new Float64Array(t)
a5.bB(n)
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
if(!isFinite(g)||g<=0)return new A.Q(B.c,s,0,1/0)
f=r[q]
if(!(q<t))return A.a(m,q)
m[q]=f/g
g=m[q]
if(!(q<t))return A.a(l,q)
l[q]=g
h+=r[q]*m[q]}for(g=a6.length,e=1,d=0;d<a9;++d){f=b1.$0()
if(f==null?!1:f)return new A.Q(B.m,s,d,e)
a5.a2(l,j)
a5.Z(j,k)
for(c=0,q=0;q<t;++q){f=k[q]
if(!(q<i))return A.a(a8,q)
b=a8[q]
a=l[q]
if(!(q<t))return A.a(k,q)
k[q]=f+a7*b*a
c+=l[q]*k[q]}if(!isFinite(c)||c<=0||!isFinite(h))return new A.Q(B.c,s,d,e)
a0=h/c
for(q=0;q<t;++q){f=s[q]
b=l[q]
if(!(q<t))return A.a(s,q)
s[q]=f+a0*b
b=r[q]
f=k[q]
if(!(q<t))return A.a(r,q)
r[q]=b-a0*f}e=A.X(r)/o
if(!isFinite(e))return new A.Q(B.c,s,d+1,e)
a1=0
if(e<=b0){e=A.di(a5,a6,a8,a7,s,null)
if(e<=b0)return new A.Q(B.e,s,d+1,e)
a5.a2(s,j)
for(a2=0;a2<p;++a2){f=j[a2]
if(!(a2<g))return A.a(a6,a2)
b=a6[a2]
if(!(a2<p))return A.a(j,a2)
j[a2]=f+b}a5.Z(j,r)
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
l[q]=f+a4*b}h=a3}e=A.di(a5,a6,a8,a7,s,null)
return new A.Q(e<=b0?B.e:B.l,s,d,e)},
$ibl:1}
A.cy.prototype={
a7(a,b,c,d,e,f,g){var t,s,r,q,p,o
u.F.a(g)
t=a.b
if(t<=64&&(a.a+t)*t<=262144)return B.K.a7(a,b,c,d,e,f,g)
s=0
if(t>=256){t=a.e.length
r=t>625e3?2e7:t*32
q=B.U.bW(a,b,c,d,e,r,f,g)
if(q!=null){t=q.a
p=!0
if(t!==B.e)if(t!==B.m)t=t===B.c&&q.c===0
else t=p
else t=p
if(t)return q
s=q.c
if(s>=e)return new A.Q(B.l,q.b,s,q.d)}}o=B.T.a7(a,b,c,d,e-s,f,g)
return s===0?o:new A.Q(o.a,o.b,s+o.c,o.d)},
$ibl:1}
A.dM.prototype={}
A.b0.prototype={}
A.fv.prototype={
$4(a,b,c,d){var t,s,r=this,q=new Float64Array(r.a)
r.b.a2(a,q)
t=r.c
s=t===0?A.X(q):A.X(q)/t
if(c===B.e)t=!isFinite(s)||s>Math.max(1e-12,r.d*10)
else t=!1
return new A.b0(t?B.c:c,a)},
$3(a,b,c){return this.$4(a,b,c,null)},
$S:37}
A.fw.prototype={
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
$S:45}
A.cl.prototype={}
A.fg.prototype={
$3$cancelled$finite$iterationLimit(a,b,c){var t=this.a
return new A.cl(t.a,this.b,a,b,c,t.d,t.c,t.b)},
$0(){return this.$3$cancelled$finite$iterationLimit(!1,!0,!1)},
$1$cancelled(a){return this.$3$cancelled$finite$iterationLimit(a,!0,!1)},
$1$iterationLimit(a){return this.$3$cancelled$finite$iterationLimit(!1,!0,a)},
$1$finite(a){return this.$3$cancelled$finite$iterationLimit(!1,a,!1)},
$S:17}
A.ff.prototype={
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
$S:18}
A.d_.prototype={
bW(e0,e1,e2,e3,e4,e5,e6,e7){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1,a2,a3,a4,a5,a6,a7,a8,a9,b0,b1,b2,b3,b4,b5,b6,b7,b8,b9,c0,c1,c2,c3,c4,c5,c6,c7,c8,c9,d0,d1,d2,d3,d4,d5,d6,d7,d8=null,d9={}
u.F.a(e7)
t=e0.b
d1=e1.length
d2=e0.a
d3=!0
if(d1===d2)if(e3.length===t)if(isFinite(e6))d3=e6<=0
if(d3)throw A.d(A.u("Invalid sparse LDLT arguments or resource limits.",d8))
s=new A.dg(e7)
d9.a=0
d9.b=1/0
d9.c=null
r=new A.e7(d9,t)
try{s.ag()
if(e4===0){d1=r.$1(B.l)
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
if(d3==null?!1:d3)A.n(B.b)}if(!isFinite(q)){d1=r.$1(B.c)
return d1}}for(d1=e3.length,d4=0;d4<d1;++d4){p=e3[d4]
d3=s
d5=++d3.b
if(d5>=256){d3.b=0
d3=d3.a.$0()
if(d3==null?!1:d3)A.n(B.b)}if(isFinite(p)){d3=p
if(typeof d3!=="number")return d3.A()
d3=d3<0}else d3=!0
if(d3){d1=r.$1(B.c)
return d1}}o=e0.c
n=e0.d
m=e0.e
if(J.y(o)!==d2+1||J.y(n)!==J.y(m)||J.c(o,0)!==0||J.iN(o)!==J.y(m)){d1=A.u("Invalid current sparse Jacobian dimensions.",d8)
throw A.d(d1)}l=0
k=0
for(;;){d3=k
if(typeof d3!=="number")return d3.A()
if(!(d3<d2))break
d3=s
d5=++d3.b
if(d5>=256){d3.b=0
d3=d3.a.$0()
if(d3==null?!1:d3)A.n(B.b)}j=J.c(o,k)
d3=k
if(typeof d3!=="number")return d3.k()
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
if(typeof d3!=="number")return d3.p()
if(typeof d5!=="number")return A.z(d5)
h=d3-d5
if(!J.I(h,0)){d3=h
d5=l
if(typeof d5!=="number")return A.z(d5)
d6=h
if(typeof d6!=="number")return A.z(d6)
d6=B.n.b4(4e6-d5,d6)
if(typeof d3!=="number")return d3.V()
d6=d3>d6
d3=d6}else d3=!1
if(d3)return d8
d3=l
d5=h
d6=h
if(typeof d5!=="number")return d5.j()
if(typeof d6!=="number")return A.z(d6)
if(typeof d3!=="number")return d3.k()
l=d3+d5*d6
d3=k
if(typeof d3!=="number")return d3.k()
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
if(d3==null?!1:d3)A.n(B.b)}if(J.c(n,g)>=0){d3=J.c(n,g)
d5=t
if(typeof d5!=="number")return A.z(d5)
d5=d3>=d5
d3=d5}else d3=!0
if(d3){d1=A.u("Current sparse column index out of range.",d8)
throw A.d(d1)}if(!isFinite(J.c(m,g))){d1=r.$1(B.c)
return d1}d3=g
if(typeof d3!=="number")return d3.k()
g=d3+1}s.ag()
d3=l
d5=e5==null?2e7:Math.min(2e7,e5)
f=this.c6(e0,d3,d5,s)
if(f==null)return d8
d9.c=new Float64Array(t)
e=new Float64Array(t)
d=0
for(;;){d3=d
if(typeof d3!=="number")return d3.A()
if(!(d3<d2))break
d3=s.a.$0()
if(d3==null?!1:d3)A.n(B.b)
c=B.a.h(f.c,d)
for(;;){d3=c
d5=f.c
d6=d
if(typeof d6!=="number")return d6.k();++d6
if(d6>>>0!==d6||d6>=d5.length)return A.a(d5,d6)
d6=d5[d6]
if(typeof d3!=="number")return d3.A()
if(!(d3<d6))break
d3=s
d5=++d3.b
if(d5>=256){d3.b=0
d3=d3.a.$0()
if(d3==null?!1:d3)A.n(B.b)}d3=f.f
d5=B.a.h(f.d,c)
if(!(d5>=0&&d5<d3.length))return A.a(d3,d5)
d5=d3[d5]
J.a8(e,d5,J.c(e,d5)-J.c(m,c)*B.d.h(e1,d))
d3=c
if(typeof d3!=="number")return d3.k()
c=d3+1}d3=d
if(typeof d3!=="number")return d3.k()
d=d3+1}b=A.X(e)
if(!isFinite(b)){d1=r.$1(B.c)
return d1}if(J.I(b,0)){d9.b=A.di(e0,e1,e3,e2,d9.c,s.gbE())
s.ag()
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
if(d3==null?!1:d3)A.n(B.b)
a1=B.a.h(f.c,a0)
d3=f.c
d5=a0
if(typeof d5!=="number")return d5.k();++d5
if(d5>>>0!==d5||d5>=d3.length)return A.a(d3,d5)
a2=d3[d5]
a3=a1
for(;;){d3=a3
d5=a2
if(typeof d3!=="number")return d3.A()
if(typeof d5!=="number")return A.z(d5)
if(!(d3<d5))break
d3=f.f
d5=B.a.h(f.d,a3)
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
if(d3==null?!1:d3)A.n(B.b)}d3=f.f
d5=B.a.h(f.d,a6)
if(!(d5>=0&&d5<d3.length))return A.a(d3,d5)
a7=d3[d5]
d3=a4
d5=a7
if(typeof d3!=="number")return d3.A()
if(typeof d5!=="number")return A.z(d5)
if(d3<d5)break A
d3=B.a.h(f.x,a7).h(0,a4)
d3.toString
a8=d3
d3=J.c(a,a8)
d5=a5
d6=J.c(m,a6)
if(typeof d5!=="number")return d5.j()
a9=d3+d5*d6
if(!isFinite(a9)){d1=r.$1(B.c)
return d1}J.a8(a,a8,a9)}d3=a6
if(typeof d3!=="number")return d3.k()
a6=d3+1}d3=a3
if(typeof d3!=="number")return d3.k()
a3=d3+1}d3=a0
if(typeof d3!=="number")return d3.k()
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
if(d2==null?!1:d2)A.n(B.b)}b1=B.a.h(f.w,b0)
d2=J.c(a,b1)
d3=B.a.h(f.e,b0)
if(!(d3>=0&&d3<d1))return A.a(e3,d3)
b2=d2+e2*e3[d3]
if(!isFinite(b2)){d1=r.$1(B.c)
return d1}J.a8(a,b1,b2)
d2=b0
if(typeof d2!=="number")return d2.k()
b0=d2+1}b3=new Float64Array(t)
b4=0
for(;;){d1=b4
d2=t
if(typeof d1!=="number")return d1.A()
if(typeof d2!=="number")return A.z(d2)
if(!(d1<d2))break
d1=s.a.$0()
if(d1==null?!1:d1)A.n(B.b)
b5=B.a.h(f.r,b4)
b6=B.a.h(f.w,b4)
b7=J.c(a,b6)
if(isFinite(b7)){d1=b7
if(typeof d1!=="number")return d1.cV()
d1=d1<=0}else d1=!0
if(d1){d1=r.$1(B.c)
return d1}J.a8(b3,b4,b7)
b8=1
for(;;){d1=b8
d2=J.y(b5)
if(typeof d1!=="number")return d1.A()
if(!(d1<d2))break
d1=s
d2=++d1.b
if(d2>=256){d1.b=0
d1=d1.a.$0()
if(d1==null?!1:d1)A.n(B.b)}d1=b6
d2=b8
if(typeof d1!=="number")return d1.k()
if(typeof d2!=="number")return A.z(d2)
d2=d1+d2
d1=J.c(a,d2)
d3=b7
if(typeof d3!=="number")return A.z(d3)
J.a8(a,d2,d1/d3)
d1=b6
d2=b8
if(typeof d1!=="number")return d1.k()
if(typeof d2!=="number")return A.z(d2)
if(!isFinite(J.c(a,d1+d2))){d1=r.$1(B.c)
return d1}d1=b8
if(typeof d1!=="number")return d1.k()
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
if(typeof d2!=="number")return d2.k()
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
if(d1==null?!1:d1)A.n(B.b)}d1=J.c(c0,J.c(b5,c2))
d1.toString
c3=d1
d1=J.c(a,c3)
d2=c1
d3=b6
d5=c2
if(typeof d3!=="number")return d3.k()
if(typeof d5!=="number")return A.z(d5)
d5=J.c(a,d3+d5)
if(typeof d2!=="number")return d2.j()
c4=d1-d2*d5
if(!isFinite(c4)){d1=r.$1(B.c)
return d1}J.a8(a,c3,c4)
d1=c2
if(typeof d1!=="number")return d1.k()
c2=d1+1}d1=b9
if(typeof d1!=="number")return d1.k()
b9=d1+1}d1=b4
if(typeof d1!=="number")return d1.k()
b4=d1+1}c5=A.ii(f,a,b3,e,s)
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
if(d1==null?!1:d1)A.n(B.b)}d1=d9.c
d2=B.a.h(f.e,c6)
d3=J.c(c5,c6)
d1.$flags&2&&A.q(d1)
if(!(d2>=0&&d2<d1.length))return A.a(d1,d2)
d1[d2]=d3
d1=c6
if(typeof d1!=="number")return d1.k()
c6=d1+1}c7=0
for(;;){d1=s.a.$0()
if(d1==null?!1:d1)A.n(B.b)
d9.b=A.di(e0,e1,e3,e2,d9.c,s.gbE())
d1=s.a.$0()
if(d1==null?!1:d1)A.n(B.b)
d1=d9.b
if(!isFinite(d1)){d1=r.$1(B.c)
return d1}if(d1<=e6){d1=r.$1(B.e)
return d1}if(d9.a>=e4){d1=r.$1(B.l)
return d1}if(J.I(c7,2)){d1=r.$1(B.c)
return d1}++d9.a
c8=A.kh(e0,f,e1,e3,e2,d9.c,s)
c5=A.ii(f,a,b3,c8,s)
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
if(d1==null?!1:d1)A.n(B.b)}d0=B.a.h(f.e,c9)
d1=d9.c
B.d.m(d1,d0,B.d.h(d1,d0)+J.c(c5,c9))
if(!isFinite(B.d.h(d9.c,d0))){d1=r.$1(B.c)
return d1}d1=c9
if(typeof d1!=="number")return d1.k()
c9=d1+1}d1=c7
if(typeof d1!=="number")return d1.k()
c7=d1+1}}catch(d7){d1=A.cx(d7)
if(d1 instanceof A.de)return r.$1(B.m)
else if(d1 instanceof A.df)return r.$1(B.c)
else throw d7}},
c6(a,b,c,d){var t,s,r,q,p=$.he()
A.j0(a)
s=p.a.get(a)
if(s!=null&&s.cD(a,d)){if(s instanceof A.co)return s.y<=262144&&s.z<=2e7&&s.Q<=c&&s.as<=4e6?s:null
if(s instanceof A.cn&&s.e===4096&&s.f===262144&&s.r===2e7&&s.w===c&&s.x===4e6)return null}t=null
try{t=this.bY(a,b,c,d)}catch(r){if(A.cx(r) instanceof A.dh)t=null
else throw r}p=$.he()
q=t
if(q==null){q=u.S
q=new A.cn(4096,262144,2e7,c,4e6,a.a,a.b,A.x(a.c,q),A.x(a.d,q))}p.$ti.i("1?").a(q)
p.a.set(a,q)
return t},
bY(d7,d8,d9,e0){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1,a2,a3,a4,a5,a6,a7,a8,a9,b0,b1,b2,b3,b4,b5,b6,b7,b8,b9,c0,c1,c2,c3,c4,c5,c6,c7,c8,c9,d0,d1,d2=null,d3={},d4=d7.b,d5=new A.f5(2e7),d6=d7.a
if(!d5.I(0,d6+d7.e.length))return d2
t=u.S
s=A.x(d7.c,t)
r=A.x(d7.d,t)
q=J.aL(d4,u.f)
for(p=0;p<d4;++p)q[p]=A.bs(t)
d3.a=d4
o=new A.e8(d3,this,q)
for(n=s.length,m=r.length,l=e0.a,k=0;k<d6;){j=l.$0()
if(j==null?!1:j)A.n(B.b)
if(!(k<n))return A.a(s,k)
i=s[k];++k
if(!(k<n))return A.a(s,k)
for(;i<s[k];i=h)for(h=i+1,g=h;g<s[k];++g){j=++e0.b
if(j>=256){e0.b=0
j=l.$0()
if(j==null?!1:j)A.n(B.b)}if(!d5.I(0,1))return d2
if(!(i>=0&&i<m))return A.a(r,i)
j=r[i]
if(!(g>=0&&g<m))return A.a(r,g)
if(!o.$2(j,r[g]))return d2}}if(d4>=256){f=new A.f4(d5,e0)
f.bS(q,d5,e0)}else f=d2
n=f==null
if(n){e=J.aL(d4,t)
for(d=0;d<d4;d=c){c=d+1
e[d]=c}b=e}else b=B.x
a=A.T(d4,0,!1,t)
a0=A.T(d4,0,!1,t)
m=u.A
a1=A.b([],m)
for(a2=d4+1,j=!n,a3=0,a4=0,a5=0;a5<d4;++a5){a6=l.$0()
if(a6==null?!1:a6)A.n(B.b)
a7=-1
if(j){if(!f.a.I(0,1))A.n(B.r)
a6=f.b
a8=++a6.b
if(a8>=256){a6.b=0
a6=a6.a.$0()
if(a6==null?!1:a6)A.n(B.b)}a6=f.c
a6===$&&A.Z()
d=B.a.gaN(a6)
if(0>=a6.length)return A.a(a6,-1)
a9=a6.pop()
a8=f.d
a8===$&&A.Z()
B.a.m(a8,d,-1)
if(a6.length!==0){B.a.m(a6,0,a9)
B.a.m(a8,a9,0)
f.aw(0)}if(!(d<q.length))return A.a(q,d)
b0=q[d].a
b1=d}else{if(!d5.I(0,d4-a5))return d2
b2=a3
b0=a2
b1=-1
b3=-1
while(b2<d4){a6=++e0.b
if(a6>=256){e0.b=0
a6=l.$0()
if(a6==null?!1:a6)A.n(B.b)}if(!(b2>=0&&b2<q.length))return A.a(q,b2)
b4=q[b2].a
if(b4<b0){b0=b4
a7=b3
b1=b2}if(!(b2<b.length))return A.a(b,b2)
b5=b[b2]
b3=b2
b2=b5}}if(!(b1>=0&&b1<q.length))return A.a(q,b1)
a6=q[b1]
b6=A.O(a6,A.k(a6).c)
B.a.b_(b6)
a6=(b0&1)===0
b7=a6?B.f.a5(b0,2):b0
b8=b0+1
b8=a6?b8:B.f.a5(b8,2)
if(b7!==0&&b8>B.f.b4(d9-a4,b7))return d2
a4+=b7*b8
if(!d5.I(0,b0))return d2
B.a.m(a,a5,b1)
B.a.m(a0,b1,a5)
B.a.q(a1,b6)
if(n){a6=b.length
if(a7<0){if(!(b1<a6))return A.a(b,b1)
a3=b[b1]}else{if(!(b1<a6))return A.a(b,b1)
a8=b[b1]
b.$flags&2&&A.q(b)
if(!(a7<a6))return A.a(b,a7)
b[a7]=a8}}for(i=0;a6=b6.length,i<a6;i=h){a6=++e0.b
if(a6>=256){e0.b=0
a6=l.$0()
if(a6==null?!1:a6)A.n(B.b)}if(!(i<b6.length))return A.a(b6,i)
a6=b6[i]
if(!(a6>=0&&a6<q.length))return A.a(q,a6)
q[a6].aV(0,b1)
for(h=i+1,g=h;g<b6.length;++g){a6=++e0.b
if(a6>=256){e0.b=0
a6=l.$0()
if(a6==null?!1:a6)A.n(B.b)}if(!d5.I(0,1))return d2
a6=b6.length
if(!(i<a6))return A.a(b6,i)
a8=b6[i]
if(!(g<a6))return A.a(b6,g)
if(!o.$2(a8,b6[g]))return d2}}if(!(b1<q.length))return A.a(q,b1)
a8=q[b1]
if(a8.a>0){a8.b=a8.c=a8.d=a8.e=a8.f=null
a8.a=0
a8.r=a8.r+1&1073741823}if(j)for(a8=f.b,b9=f.a,c0=a8.a,p=0;p<b6.length;b6.length===a6||(0,A.j)(b6),++p){c1=b6[p]
if(!(c1>=0&&c1<q.length))return A.a(q,c1)
c2=q[c1].a
if(!b9.I(0,1))A.n(B.r)
c3=++a8.b
if(c3>=256){a8.b=0
c3=c0.$0()
if(c3==null?!1:c3)A.n(B.b)}c3=f.e
c3===$&&A.Z()
if(!(c1<c3.length))return A.a(c3,c1)
c4=c3[c1]
B.a.m(c3,c1,c2)
if(c2<c4){c2=f.d
c2===$&&A.Z()
if(!(c1<c2.length))return A.a(c2,c1)
f.ci(c2[c1])}else if(c2>c4){c2=f.d
c2===$&&A.Z()
if(!(c1<c2.length))return A.a(c2,c1)
f.aw(c2[c1])}}}if(!d5.I(0,d3.a))return d2
c5=A.b([],m)
n=u.t
c6=A.b([0],n)
c7=A.b([],u.eR)
for(d=0;d<d4;++d){m=l.$0()
if(m==null?!1:m)A.n(B.b)
m=A.b([d],n)
if(!(d<a1.length))return A.a(a1,d)
j=a1[d]
a6=j.length
p=0
for(;p<j.length;j.length===a6||(0,A.j)(j),++p){c1=j[p]
if(!(c1>=0&&c1<d4))return A.a(a0,c1)
m.push(a0[c1])}B.a.b_(m)
c8=B.a.gai(c6)
c9=A.A(t,t)
for(d0=0;d0<m.length;++d0){j=++e0.b
if(j>=256){e0.b=0
j=l.$0()
if(j==null?!1:j)A.n(B.b)}if(!(d0<m.length))return A.a(m,d0)
c9.m(0,m[d0],c8+d0)}d1=A.bt(m,!1,t)
d1.$flags=3
B.a.q(c5,d1)
B.a.q(c6,c8+m.length)
B.a.q(c7,A.fM(c9,t,t))}return new A.co(A.x(a,t),A.x(a0,t),A.x(c5,u.L),A.x(c6,t),A.x(c7,u.bS),d3.a,d5.b,a4,d8,d6,d4,s,r)},
$ibl:1}
A.e7.prototype={
$1(a){var t=this.a,s=t.c
if(s==null)s=new Float64Array(this.b)
return new A.Q(a,s,t.a,t.b)},
$S:19}
A.e8.prototype={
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
t[a].q(0,b)
if(!(b>=0&&b<t.length))return A.a(t,b)
t[b].q(0,a)
return!0},
$S:20}
A.f5.prototype={
I(a,b){var t=this.b
if(b>this.a-t)return!1
this.b=t+b
return!0}}
A.f4.prototype={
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
t=q.a(A.T(l,0,!1,t))
m.e!==$&&A.cw()
m.e=t
for(q=m.b,p=q.a,r=0;r<l;++r){o=++q.b
if(o>=256){q.b=0
o=p.$0()
if(o==null?!1:o)A.n(B.b)}if(!(r<a.length))return A.a(a,r)
B.a.m(t,r,a[r].a)}for(n=(l/2|0)-1;n>=0;--n)m.aw(n)},
cj(){if(!this.a.I(0,1))throw A.d(B.r)
this.b.bF()},
aE(a,b){var t,s,r
this.cj()
t=this.e
t===$&&A.Z()
s=t.length
if(!(a<s))return A.a(t,a)
r=t[a]
if(!(b<s))return A.a(t,b)
t=t[b]
if(r>=t)t=r===t&&a<b
else t=!0
return t},
bn(a,b){var t,s,r=this.c
r===$&&A.Z()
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
t===$&&A.Z()
if(!(a<r.length))return A.a(r,a)
B.a.m(t,r[a],a)
B.a.m(t,s,b)},
aw(a){var t,s,r,q,p,o=this
for(;;a=t){t=a*2+1
s=o.c
s===$&&A.Z()
r=s.length
if(t>=r)return
q=t+1
if(q<r){if(!(q>=0))return A.a(s,q)
p=s[q]
if(!(t>=0))return A.a(s,t)
p=o.aE(p,s[t])
r=p}else r=!1
if(r)t=q
r=s.length
if(!(t>=0&&t<r))return A.a(s,t)
p=s[t]
if(!(a>=0&&a<r))return A.a(s,a)
if(!o.aE(p,s[a]))return
o.bn(a,t)}},
ci(a){var t,s,r,q
for(;a>0;a=t){t=B.f.a5(a-1,2)
s=this.c
s===$&&A.Z()
r=s.length
if(!(a<r))return A.a(s,a)
q=s[a]
if(!(t>=0&&t<r))return A.a(s,t)
if(!this.aE(q,s[t]))return
this.bn(a,t)}}}
A.dh.prototype={}
A.co.prototype={}
A.cn.prototype={}
A.bz.prototype={
cD(a,b){var t,s,r,q,p,o,n,m=this
if(m.a!==a.a||m.b!==a.b||m.c.length!==a.c.length||m.d.length!==a.d.length)return!1
for(t=m.c,s=t.length,r=a.c,q=r.length,p=b.a,o=0;o<s;++o){n=++b.b
if(n>=256){b.b=0
n=p.$0()
if(n==null?!1:n)A.n(B.b)}n=t[o]
if(!(o<q))return A.a(r,o)
if(n!==r[o])return!1}for(t=m.d,s=t.length,r=a.d,q=r.length,o=0;o<s;++o){n=++b.b
if(n>=256){b.b=0
n=p.$0()
if(n==null?!1:n)A.n(B.b)}n=t[o]
if(!(o<q))return A.a(r,o)
if(n!==r[o])return!1}return!0}}
A.dg.prototype={
ag(){var t=this.a.$0()
if(t==null?!1:t)throw A.d(B.b)},
bF(){var t=++this.b
if(t>=256){this.b=0
this.ag()}}}
A.de.prototype={}
A.df.prototype={}
A.b5.prototype={
gby(a){return isFinite(this.a)&&isFinite(this.b)&&isFinite(this.c)},
gu(a){return A.X(A.b([this.a,this.b,this.c],u.n))},
aT(){var t,s,r,q,p=this,o=p.a,n=p.b,m=p.c,l=Math.max(Math.abs(o),Math.max(Math.abs(n),Math.abs(m)))
if(!p.gby(0)||l===0)throw A.d(A.u("A direction must be finite and nonzero.",null))
t=o/l
s=n/l
r=m/l
q=Math.sqrt(t*t+s*s+r*r)
return new A.b5(t/q,s/q,r/q)},
n(a){return"Vec3("+A.m(this.a)+", "+A.m(this.b)+", "+A.m(this.c)+")"}}
A.bQ.prototype={}
A.dP.prototype={}
A.bN.prototype={}
A.bP.prototype={}
A.dz.prototype={
cK(a,b,c){var t=null
if(!b.gby(0))throw A.d(A.u("A point must be finite.",t))
this.bg(A.aK(c,a,t,t,t,t,A.b([b.a,b.b,b.c],u.n)))
return new A.bQ(a)},
bw(a,b,c,d){var t=u.n,s=A.b([b],t),r=A.b([c],t)
this.bg(A.aK(!0,a,r,null,null,d==null?null:A.b([d],t),s))
return new A.dP(a)},
co(a,b,c){return this.bw(a,b,c,null)},
cp(a,b,c,d){return this.a4(a,A.b([b.a,c.a,d.a],u.s),1,new A.dC(),1e-7)},
cs(a,b,c){return this.a4(a,A.b([b.a.a,b.b.a,c.a.a,c.b.a],u.s),1,new A.dD(),1e-7)},
aU(a,b,c){return this.a4(a,A.b([b.a,c.a.a],u.s),1,new A.dG(c),1e-7)},
cH(a,b,c){return this.a4(a,A.b([b.a.a,b.b.a,c.a.a,c.b.a],u.s),3,new A.dE(),1e-9/Math.sqrt(3))},
cI(a,b,c){return this.a4(a,A.b([b.a.a,b.b.a,c.a.a,c.b.a],u.s),1,new A.dF(),1e-9)},
ck(a,b,c,d){var t=A.b([b.a.a,b.b.a,c.a.a,c.b.a,d.a],u.s)
this.a4(a,t,1,new A.dB(null),1e-9)},
af(a){var t,s,r,q,p,o=this.d,n=a.a
if(o.N(n))throw A.d(A.u("Duplicate geometric constraint "+n+".",null))
for(t=a.b,s=t.length,r=this.c,q=0;q<s;++q){p=t[q]
if(!r.N(p))throw A.d(A.u("Unknown parameter "+p+".",null))}o.m(0,n,a)},
bg(a){var t=this.c,s=a.a
if(t.N(s))throw A.d(A.u("Duplicate geometric parameter "+s+".",null))
t.m(0,s,a)},
a4(a,b,c,d,e){var t,s,r,q
u.k.a(b)
u.v.a(d)
t=A.aP(b,A.D(b).c)
s=A.O(t,A.k(t).c)
t=A.b([],u.t)
for(r=b.length,q=0;q<b.length;b.length===r||(0,A.j)(b),++q)t.push(B.a.Y(s,b[q]))
this.af(A.fQ(new A.dA(d,t),a,s,c,e))}}
A.dC.prototype={
$1(a){var t,s
u.V.a(a)
if(2>=a.length)return A.a(a,2)
t=a[2]
if(0>=t.length)return A.a(t,0)
if(t[0].a<0)throw A.d(A.aD("Distance is negative."))
t=A.a9(A.aH(a[0],a[1]))
if(2>=a.length)return A.a(a,2)
s=a[2]
if(0>=s.length)return A.a(s,0)
return A.b([t.p(0,s[0])],u.W)},
$S:0}
A.dD.prototype={
$1(a){var t
u.V.a(a)
if(1>=a.length)return A.a(a,1)
t=A.a9(A.aH(a[1],a[0]))
if(3>=a.length)return A.a(a,3)
return A.b([t.p(0,A.a9(A.aH(a[3],a[2])))],u.W)},
$S:0}
A.dG.prototype={
$1(a){var t,s
u.V.a(a)
t=a.length
if(0>=t)return A.a(a,0)
s=a[0]
if(1>=t)return A.a(a,1)
return A.b([A.jO(A.aH(s,a[1]),this.a.b)],u.W)},
$S:0}
A.dE.prototype={
$1(a){var t
u.V.a(a)
if(1>=a.length)return A.a(a,1)
t=A.L(A.aH(a[1],a[0]))
if(3>=a.length)return A.a(a,3)
return A.i3(t,A.L(A.aH(a[3],a[2])))},
$S:0}
A.dF.prototype={
$1(a){var t
u.V.a(a)
if(1>=a.length)return A.a(a,1)
t=A.L(A.aH(a[1],a[0]))
if(3>=a.length)return A.a(a,3)
return A.b([A.i5(t,A.L(A.aH(a[3],a[2])))],u.W)},
$S:0}
A.dB.prototype={
$1(a){var t,s,r,q,p,o
u.V.a(a)
if(1>=a.length)return A.a(a,1)
t=A.L(A.aH(a[1],a[0]))
if(3>=a.length)return A.a(a,3)
s=A.L(A.aH(a[3],a[2]))
r=A.a9(A.i3(t,s))
q=r.aL(A.i5(t,s))
if(4>=a.length)return A.a(a,4)
p=a[4]
if(0>=p.length)return A.a(p,0)
o=q.p(0,p[0])
if(o.a>3.141592653589793)o=o.p(0,6.283185307179586)
p=A.b([o.a<-3.141592653589793?o.k(0,6.283185307179586):o],u.W)
return p},
$S:0}
A.dA.prototype={
$1(a){var t,s,r,q,p
u.V.a(a)
t=A.b([],u.h)
for(s=this.b,r=s.length,q=0;q<s.length;s.length===r||(0,A.j)(s),++q){p=s[q]
if(!(p>=0&&p<a.length))return A.a(a,p)
t.push(a[p])}return this.a.$1(t)},
$S:0}
A.cL.prototype={
ah(a){return a.length===this.a&&B.d.ab(a,new A.dH())}}
A.dH.prototype={
$1(a){return isFinite(a)},
$S:1}
A.cI.prototype={
bC(a,b,c){var t,s,r,q,p,o,n
for(t=this.a,s=a.length,r=b.length,q=c.$flags|0,p=0;p<t;++p){if(!(p<s))return A.a(a,p)
o=a[p]
if(!(p<r))return A.a(b,p)
n=b[p]
q&2&&A.q(c)
if(!(p<c.length))return A.a(c,p)
c[p]=o+n}},
cJ(a,b){var t,s,r,q,p=b.length
B.d.a1(b,0,p,0)
for(t=this.a,s=b.$flags|0,r=0;r<t;++r){q=r*t+r
s&2&&A.q(b)
if(!(q<p))return A.a(b,q)
b[q]=1}}}
A.ay.prototype={
bN(a,b,c,d,e,f,g){var t,s,r,q,p,o,n,m=this,l=m.a,k=!0
if(l.length!==0)if(!J.hj(g)){t=m.r.a
s=g.length
if(t===s)if(t>0)if(m.d.length===s)if(m.e.length===s){k=m.f
k=k.length!==t||B.a.W(k,new A.dI())}}if(k)throw A.d(A.u("Invalid parameter block "+l+".",null))
for(k=g.length,t=m.d,s=t.length,r=m.e,q=r.length,p=0;p<k;++p){if(!(p<s))return A.a(t,p)
o=t[p]
if(!isNaN(o)){if(!(p<q))return A.a(r,p)
n=r[p]
o=isNaN(n)||o>n}else o=!0
if(o)throw A.d(A.u("Invalid bounds for "+l+".",null))}m.bs(g)},
bs(a){var t,s,r,q,p,o,n,m=this
u.H.a(a)
if(a.length!==m.b.length||!m.r.ah(new Float64Array(A.V(a))))throw A.d(A.u("Invalid coordinates for "+m.a+".",null))
for(t=a.length,s=m.d,r=s.length,q=m.e,p=q.length,o=0;o<t;++o){n=a[o]
if(!(o<r))return A.a(s,o)
if(!(n<s[o])){if(!(o<p))return A.a(q,o)
n=n>q[o]}else n=!0
if(n)throw A.d(A.u("Coordinates for "+m.a+" lie outside their bounds.",null))}}}
A.dI.prototype={
$1(a){A.ao(a)
return!isFinite(a)||a<=0},
$S:1}
A.aa.prototype={
b5(a,b,c,d,e,f,g,h){var t,s,r=this,q=r.a,p=!0
if(q.length!==0){t=r.c
if(t>0){s=r.b
if(A.aP(s,A.D(s).c).a===c.length){s=r.e
if(s.length===t){p=r.f
p=p.length!==t||B.a.W(s,new A.dN())||B.a.W(p,new A.dO())}}}}if(p)throw A.d(A.u("Invalid residual block "+q+".",null))},
ct(a,b,c){return this.d.$3(a,b,c)}}
A.dN.prototype={
$1(a){A.ao(a)
return!isFinite(a)||a<=0},
$S:1}
A.dO.prototype={
$1(a){A.ao(a)
return!isFinite(a)||a<=0},
$S:1}
A.b7.prototype={}
A.ec.prototype={
$3(a,b,c){A.i8(this.a,this.b,this.c,u.E.a(a),b,u.D.a(c),null,null)},
$S:14}
A.fe.prototype={
$2(a,b){return A.t(a)+u.q.a(b).length},
$S:16}
A.cM.prototype={}
A.dp.prototype={
bM(b2){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1,a2,a3,a4,a5,a6,a7,a8,a9,b0,b1=this
for(t=b1.a,s=t.length,r=b1.c,q=0;q<s;++q){if(r.N(t[q].a))throw A.d(A.u("Duplicate parameter "+t[q].a+".",null))
r.m(0,t[q].a,q)}p=u.S
o=J.aL(s,p)
for(q=0;q<s;++q)o[q]=q
n=new A.dw(o)
m=A.b([],u.A)
for(l=b1.b,k=l.length,j=u.fT,i=u.dD,h=i.i("h.E"),g=b1.d,f=u.t,e=0;e<k;++e){d=l[e]
c=d.a
if(g.N(c))throw A.d(A.u("Duplicate constraint "+c+".",null))
g.m(0,c,e)
b=A.b([],f)
for(c=d.b,a=c.length,a0=0;a0<a;++a0){a1=c[a0]
a2=r.h(0,a1)
if(a2==null)throw A.d(A.u("Unknown parameter "+a1+".",null))
B.a.q(b,a2)}B.a.q(m,b)
a3=A.O(new A.am(b,j.a(new A.dq(b1)),i),h)
for(q=1;q<a3.length;++q){c=n.$1(a3[q])
if(0>=a3.length)return A.a(a3,0)
B.a.m(o,c,n.$1(a3[0]))}}r=u.L
a4=A.A(p,r)
for(q=0;q<s;++q)if(!t[q].c)J.ag(a4.ak(n.$1(q),new A.dr()),q)
a5=A.A(p,r)
for(e=0;e<k;++e){if(!(e<m.length))return A.a(m,e)
t=m[e]
s=A.D(t)
a3=new A.am(t,s.i("r(1)").a(new A.ds(b1)),s.i("am<1>"))
if(!a3.gv(0).l())a6=-1
else{a7=a3.gv(0)
if(!a7.l())A.n(A.bU())
a6=n.$1(a7.gt())}J.ag(a5.ak(a6,new A.dt()),e)}t=A.hE(p)
t.B(0,new A.a3(a4,a4.$ti.i("a3<1>")))
t.B(0,new A.a3(a5,a5.$ti.i("a3<1>")))
for(t=A.jl(t,t.r,A.k(t).c),s=b1.e,r=b1.f,l=u.eq,k=b1.r,j=t.$ti.c;t.l();){i=t.d
if(i==null)i=j.a(i)
h=k.length
g=a4.h(0,i)
if(g==null)g=B.x
i=a5.h(0,i)
if(i==null)i=B.x
f=A.b([],l)
a8=new A.b8(h,g,A.A(p,p),f)
a8.bR(h,b1,g,i,m)
B.a.q(k,a8)
for(i=g.length,a0=0;a0<g.length;g.length===i||(0,A.j)(g),++a0)s.ak(g[a0],new A.du()).q(0,h)
for(i=f.length,a0=0;a0<f.length;f.length===i||(0,A.j)(f),++a0){a9=f[a0]
r.m(0,a9.a,h)
for(g=a9.b,c=g.length,b0=0;b0<g.length;g.length===c||(0,A.j)(g),++b0)s.ak(g[b0],new A.dv()).q(0,h)}}},
gcB(){return B.a.ac(this.r,0,new A.dx(),u.S)}}
A.dw.prototype={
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
$S:11}
A.ds.prototype={
$1(a){var t
A.t(a)
t=this.a.a
if(!(a>=0&&a<t.length))return A.a(t,a)
return!t[a].c},
$S:2}
A.dt.prototype={
$0(){return A.b([],u.t)},
$S:11}
A.du.prototype={
$0(){return A.bs(u.S)},
$S:12}
A.dv.prototype={
$0(){return A.bs(u.S)},
$S:12}
A.dx.prototype={
$2(a,b){var t
A.t(a)
t=u.J.a(b).w
t===$&&A.Z()
return a+t.length},
$S:21}
A.az.prototype={
az(){return"GeometrySolveStatus."+this.b}}
A.bR.prototype={}
A.bO.prototype={
bO(a,b,c,d){var t,s=!0
if(this.a.length!==0){t=J.cv(c)
if(!t.gH(c))if(!t.W(c,new A.dJ())){t=this.c
if(isFinite(t))if(t>0){s=this.d
s=s.length!==c.length||B.a.W(s,new A.dK())}}}if(s)throw A.d(A.u("Invalid geometric preference target.",null))}}
A.dJ.prototype={
$1(a){return!isFinite(A.ao(a))},
$S:1}
A.dK.prototype={
$1(a){A.ao(a)
return!isFinite(a)||a<=0},
$S:1}
A.cN.prototype={}
A.ar.prototype={
az(){return"GeometryPreferenceStatus."+this.b}}
A.dL.prototype={}
A.b_.prototype={}
A.bS.prototype={
gcC(){var t,s,r,q,p,o,n
for(t=this.e,s=t.length,r=0,q=0;q<s;++q){p=t[q]
o=p.f
n=o==null?null:p.d-o
if(n==null)return null
r+=n}return this.a===B.k?r:null}}
A.cO.prototype={
bP(a,b){var t,s,r,q,p,o,n,m,l,k,j=this,i=A.b([],u.w)
for(t=j.a,s=t.a,r=s.length,q=0;q<r;++q)i.push(new Float64Array(A.V(s[q].b)))
j.b=u.E.a(i)
i=t.r
p=i.length
o=J.aL(p,u.S)
for(n=0;n<p;++n)o[n]=n
j.e.B(0,o)
s=A.b([],u.d3)
for(r=i.length,q=0;q<i.length;i.length===r||(0,A.j)(i),++q){m=i[q]
l=m.f
k=new Float64Array(l)
s.push(new A.cu(m,t,k,new Float64Array(l)))}u.aL.a(s)
j.d!==$&&A.cw()
j.d=s},
aX(a,b){var t,s,r,q=this
u.H.a(b)
t=q.a
s=t.c.h(0,a)
if(s==null)throw A.d(A.u("Unknown parameter "+a+".",null))
r=t.a
if(s>>>0!==s||s>=r.length)return A.a(r,s)
r[s].bs(b)
r=q.b
r===$&&A.Z()
if(s>>>0!==s||s>=r.length)return A.a(r,s)
if(A.ih(r[s],b))return
r=q.b
if(s>>>0!==s||s>=r.length)return A.a(r,s)
B.d.L(r[s],0,b)
t=t.e.h(0,s)
if(t==null)t=B.H
q.e.B(0,t);++q.w},
aZ(a,b,c){var t,s,r,q=this.bX(a,B.J,null,c,null,u.r.a(b),B.V)
try{for(t=q.b2(),s=t.$ti,t=new A.bg(t.a(),s.i("bg<1>")),s=s.c;t.l();){r=t.b
if(r==null)s.a(r)}t=q.at
t.toString
return t}finally{this.x=!1}},
bJ(a){return this.aZ(B.a2,a,null)},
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
if(!isFinite(t)||t<=0||!isFinite(s)||s<=0||!isFinite(r)||r<0||!isFinite(q)||q<0||!isFinite(p)||p<=0)A.n(A.u("Invalid geometric solve options.",a9))
m=b6.b
l=b6.e
k=b6.f
j=b6.r
i=b6.w
if(m<1||!isFinite(l)||l<=0||!isFinite(k)||k<=0||!isFinite(j)||j<=0||isNaN(i)||i<=0)A.n(A.u("Invalid geometric preference options.",a9))
if(b3!=null&&b3.a<0)throw A.d(A.u("Negative time limit.",a9))
h=A.b([],u.e2)
for(g=b5.length,f=a8.a,e=f.c,d=f.a,c=d.length,b=0;b<b5.length;b5.length===g||(0,A.j)(b5),++b){a=b5[b]
a0=A.fP(a.d,a.a,a.b,a.c)
a1=a0.a
a2=e.h(0,a1)
if(a2!=null){if(a2>>>0!==a2||a2>=c)return A.a(d,a2)
a3=!d[a2].r.ah(new Float64Array(A.V(a0.b)))}else a3=!0
if(a3)throw A.d(A.u("Invalid preference for "+a1+".",a9))
B.a.q(h,new A.aT(a2,a0,new Float64Array(A.V(a0.b))))}for(g=h.length,e=a8.e,a1=f.e,b=0;b<h.length;h.length===g||(0,A.j)(h),++b){a3=h[b].a
if(!(a3<c))return A.a(d,a3)
if(!d[a3].c){a3=a1.h(0,a3)
e.B(0,a3==null?B.H:a3)}}a4=a8.r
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
c===$&&A.Z()
c=A.fb(c)
e=A.aP(e,d)
a1=new A.e9()
$.hf()
a3=$.e3.$0()
a1.a=a3
a1.b=null
return new A.dc(a8,new A.bR(b0.a,b0.b,t,s,r,q,p,o,n),b1,b2,b3,g,h,new A.cN(b6.a,m,b6.c,b6.d,l,k,j,i),c,e,a1,f,A.bs(d))},
sbZ(a){this.c=u.D.a(a)}}
A.bf.prototype={}
A.b8.prototype={
bR(a5,a6,a7,a8,a9){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1,a2,a3,a4=this
for(t=a4.b,s=t.length,r=a4.c,q=a6.a,p=q.length,o=0;o<t.length;t.length===s||(0,A.j)(t),++o){n=t[o]
r.m(0,n,a4.e)
m=a4.e
if(!(n>=0&&n<p))return A.a(q,n)
a4.e=m+q[n].r.a}t=u.t
l=A.b([0],t)
k=A.b([],t)
for(s=a8.length,m=a6.b,j=m.length,i=a4.d,o=0;o<a8.length;a8.length===s||(0,A.j)(a8),++o){h=a8[o]
if(!(h>=0&&h<a9.length))return A.a(a9,h)
g=a9[h]
f=A.b([],t)
e=A.b([],t)
d=A.b([],t)
for(c=g.length,b=0,a=0;a<g.length;g.length===c||(0,A.j)(g),++a){n=g[a]
a0=r.h(0,n)
a1=a0==null
B.a.q(e,a1?-1:f.length)
B.a.q(d,a1?-1:b)
if(!a1){if(!(n<p))return A.a(q,n)
b+=q[n].r.a
for(a2=0;a2<q[n].r.a;++a2)B.a.q(f,a0+a2)}}B.a.q(i,new A.bf(h,g,a4.f,e,d,b))
if(!(h<j))return A.a(m,h)
a3=0
for(;a3<m[h].c;++a3){B.a.B(k,f)
B.a.q(l,k.length);++a4.f}}t=new Int32Array(A.V(l))
a4.r!==$&&A.cw()
a4.r=t
t=new Int32Array(A.V(k))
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
f===$&&A.Z()
e=t.w
e===$&&A.Z()
d=new Float64Array(e.length)
c=new A.e6(n,k,f,e,d)
c.bQ(e,k,f,n,d)
b=new A.f9(c,m,l,j,i,h,g,A.A(s,r),A.A(s,r),A.A(s,r),p,q,o)
b.bT(t,a.b)
a.e!==$&&A.kS()
a.e=b
a0=b}return a0}}
A.f9.prototype={
bT(a3,a4){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1,a2=this
for(t=a3.b,s=t.length,r=a2.y,q=a2.x,p=a4.a,o=p.length,n=a2.w,m=0;m<t.length;t.length===s||(0,A.j)(t),++m){l=t[m]
if(!(l>=0&&l<o))return A.a(p,l)
k=p[l].r.a
n.m(0,l,new Float64Array(k*k))
q.m(0,l,new Float64Array(k))
r.m(0,l,new Float64Array(k))}for(t=a3.d,s=t.length,r=a2.as,q=a4.b,n=q.length,k=a2.Q,j=u.w,i=a2.z,m=0;m<t.length;t.length===s||(0,A.j)(t),++m){h=t[m]
g=h.a
if(!(g>=0&&g<n))return A.a(q,g)
f=q[g]
e=A.b([],j)
for(d=h.b,c=d.length,b=0;b<d.length;d.length===c||(0,A.j)(d),++b){l=d[b]
if(!(l<o))return A.a(p,l)
a=p[l]
e.push(new Float64Array(a.r.a))}B.a.q(i,e)
e=A.b([],j)
for(c=d.length,a=f.c,a0=f instanceof A.b7,b=0;b<d.length;d.length===c||(0,A.j)(d),++b){l=d[b]
if(a0){if(!(l<o))return A.a(p,l)
a1=p[l].c}else a1=!1
if(a1)a1=0
else{if(!(l<o))return A.a(p,l)
a1=p[l].r.a*a}e.push(new Float64Array(a1))}B.a.q(k,e)
g=q[g]
B.a.q(r,new Float64Array(g.c))}}}
A.eK.prototype={}
A.aT.prototype={}
A.eJ.prototype={}
A.dc.prototype={
F(){var t,s=this
if(s.a.w!==s.f)return s.ch=B.D
t=s.ch
if(t!=null)return t
t=s.e
if(t!=null&&A.fN(s.z.gbx(),0).a>=t.a)return s.ch=B.a4
return null},
cg(){return this.F()!=null},
b2(){return new A.av(this.bK(),u.p)},
bK(){var t=this
return function(){var s=0,r=2,q=[],p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a
return function $async$b2(a0,a1,a2){if(a1===1){q.push(a2)
s=r}for(;;)switch(s){case 0:a=t.F()
if(a!=null){t.a_(a)
s=1
break}p=t.a,o=p.a.r,n=o.length,m=t.Q,l=t.b.a,k=t.y,j=p.f,i=t.as,h=t.x,g=0
case 3:if(!(g<o.length)){s=5
break}f=o[g]
e=p.d
e===$&&A.Z()
d=f.a
if(!(d<e.length)){A.a(e,d)
s=1
break}c=e[d]
a=t.F()
if(a!=null){t.a_(a)
s=1
break}if(!k.X(0,d)&&j.N(d)){e=j.h(0,d)
e.toString
B.a.q(m,e)
i.q(0,d);++t.k2
s=4
break}++t.k1
s=6
return a0.aK(t.aI(c,l))
case 6:if(c.r)i.q(0,d)
if(t.ay!=null){B.a.q(m,t.av(c,!1))
p=t.ay
p.toString
t.M(p,t.CW)
s=1
break}b=f.e===0||t.aa(c,h,!0)
a=t.F()
if(a!=null){t.a_(a)
s=1
break}if(!(t.a0(c,!1)<=1)){t.M(B.h,"Residual callback changed during evaluation.")
s=1
break}B.a.q(m,t.av(c,b))
s=7
return a0.b=0,1
case 7:case 4:o.length===n||(0,A.j)(o),++g
s=3
break
case 5:s=t.r.length!==0?8:9
break
case 8:s=10
return a0.aK(t.bf())
case 10:if(t.at!=null){s=1
break}case 9:a=t.F()
t.a_(a==null?B.k:a)
case 1:return 0
case 2:return a0.c=q.at(-1),3}}}},
bf(){return new A.av(this.c5(),u.p)},
c5(){var t=this
return function(){var s=0,r=2,q=[],p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1,a2,a3,a4,a5,a6,a7,a8,a9,b0,b1,b2,b3,b4,b5,b6,b7,b8,b9,c0,c1,c2,c3,c4,c5,c6,c7,c8,c9,d0,d1,d2,d3,d4,d5,d6,d7,d8,d9,e0,e1,e2,e3,e4,e5,e6,e7,e8,e9,f0,f1,f2,f3,f4,f5,f6,f7,f8,f9,g0
return function $async$bf(g1,g2,g3){if(g2===1){q.push(g3)
s=r}for(;;)A:switch(s){case 0:for(p=t.r,o=p.length,n=t.a,m=n.a,l=m.a,k=l.length,j=t.x,i=0;i<p.length;p.length===o||(0,A.j)(p),++i){h=p[i]
g=h.a
if(!(g<k)){A.a(l,g)
s=1
break A}f=l[g]
if(!(g<j.length)){A.a(j,g)
s=1
break A}A.kb(f.r,j[g],h.c)}o=B.a.gaN(t.aH())
t.cy=o
if(!isFinite(o)){t.M(B.h,"Preference objective is non-finite.")
s=1
break}o=m.r,m=o.length,g=t.Q,f=t.w,e=f.b,d=t.b,c=d.f,b=f.c,a=f.f,a0=f.w,a1=f.a,a2=f.e,a3=d.w,d=d.x,a4=f.d,f=f.r,a5=t.gaJ(),a6=u.S,a7=u.q,a8=A.D(p),a9=a8.i("r(1)"),a8=a8.i("am<1>"),b0=a8.i("h.E"),i=0
case 3:if(!(i<o.length)){s=5
break}b1=o[i]
b2=A.O(new A.am(p,a9.a(new A.eO(b1)),a8),b0)
if(b2.length===0){s=4
break}b3=n.d
b3===$&&A.Z()
b4=b1.a
if(!(b4<b3.length)){A.a(b3,b4)
s=1
break}b5=b3[b4]
b4=A.A(a6,a7)
for(b3=b1.b,b6=b3.length,b7=0;b7<b3.length;b3.length===b6||(0,A.j)(b3),++b7){b8=b3[b7]
if(!(b8>=0&&b8<k)){A.a(l,b8)
s=1
break A}b9=l[b8]
b4.m(0,b8,new Float64Array(b9.r.a))}b6=b1.f
c0=new Float64Array(b6)
c1=new Float64Array(b6)
b6=b1.c,b9=b5.c,c2=b5.d,c3=!1,c4=0
case 6:if(!!c3){s=8
break}c5=t.F()
if(c5!=null){t.a_(c5)
s=1
break}if(!t.aa(b5,j,!0)){p=t.F()
if(p==null)p=B.h
t.M(p,t.ax)
s=1
break}c6=t.c8(b5,b2)
c7=c6.a
if(!isFinite(c7)||!isFinite(c6.c)||B.d.W(c6.d,new A.eP())){t.M(B.h,"Preference objective or derivative is non-finite.")
s=1
break}if(c6.b<=a){s=8
break}c8=b5.gJ()
c9=c6.d
d0=A.kL(c8.a,c9,a3,d,a4,f,a5)
c5=t.F()
if(c5!=null){t.a_(c5)
s=1
break}d1=d0.a
if(d1!==B.e){t.M(d1===B.l?B.u:B.h,"The preference nullspace projection did not converge.")
s=1
break}d1=d0.b
d2=A.X(d1)
if(d2<=a2*Math.max(1,A.X(c9))){s=8
break}if(c4>=a1){t.M(B.u,"Preference iteration budget reached; hard constraints remain feasible, but this transaction was not committed.")
s=1
break}++t.db
for(c9=b3.length,b7=0;b7<b3.length;b3.length===c9||(0,A.j)(b3),++b7){b8=b3[b7]
d3=b4.h(0,b8)
d3.toString
if(!(b8>=0&&b8<j.length)){A.a(j,b8)
s=1
break A}B.d.L(d3,0,j[b8])}B.d.L(c0,0,b9)
B.d.L(c1,0,c2)
d4=new A.eR(t,b1,b4,b5,c0,c1)
d5=t.c7(b5,b2,d1)
if(!isFinite(d5)||d5<=0){t.M(B.h,"Preference directional curvature is undefined.")
s=1
break}d6=d2*d2/d5
if(d2*d6>a0)d6=a0/d2
c9=d1.length,d7=!1,d8=null,d9=0
case 9:if(!(e0=!1,d9<e)){s=11
break}d4.$0()
for(d3=b3.length,e1=-d6,e2=!0,e3=0,b7=0;b7<b3.length;b3.length===d3||(0,A.j)(b3),++b7){b8=b3[b7]
if(!(b8>=0&&b8<k)){A.a(l,b8)
s=1
break A}e4=l[b8]
e5=b6.h(0,b8)
e5.toString
e6=c8.x.h(0,b8)
for(e7=e6.length,e8=e4.f,e9=e8.length,f0=e6.$flags|0,f1=0;f1<e7;++f1){f2=e5+f1
if(!(f2<c9)){A.a(d1,f2)
s=1
break A}f2=d1[f2]
if(!(f1<e9)){A.a(e8,f1)
s=1
break A}f3=e8[f1]
f0&2&&A.q(e6)
e6[f1]=e1*f2*f3}e5=e4.r
e7=b4.h(0,b8)
e7.toString
if(!(b8<j.length)){A.a(j,b8)
s=1
break A}e5.bC(e7,e6,j[b8])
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
break A}f6=B.n.aM(f5,f6,f2[f1])
f4.$flags&2&&A.q(f4)
f4[f1]=f6
if(!(b8<j.length)){A.a(j,b8)
s=1
break A}f6=j[b8]
if(!(f1<f6.length)){A.a(f6,f1)
s=1
break A}f6=f6[f1]
f4=b4.h(0,b8)
if(!(f1<f4.length)){A.a(f4,f1)
s=1
break A}f4=f4[f1]
if(!(f1<e9)){A.a(e8,f1)
s=1
break A}f7=(f6-f4)/e8[f1]
e3+=f7*f7;++f1}if(!(b8<j.length)){A.a(j,b8)
s=1
break A}e2=B.w.am(e2,e5.ah(j[b8]))}if(e2&&Math.sqrt(e3)<=c){d4.$0()
c3=!0
s=11
break}s=e2?12:14
break
case 12:++t.dy
s=15
return g1.aK(t.aI(b5,b))
case 15:c5=t.F()
if(c5!=null){d4.$0()
t.a_(c5)
s=1
break}if(t.ay==null&&t.a0(b5,!1)<=1){f8=t.bi(b5,b2,!1)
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
case 8:if(!t.aa(b5,j,!0)||!(t.a0(b5,!1)<=1)){p=t.F()
if(p==null)p=B.h
o=t.ax
t.M(p,o==null?"Required constraints failed final preference validation.":o)
s=1
break}f9=t.av(b5,!0)
g0=B.a.cv(g,new A.eQ(b1))
if(g0>=0)B.a.m(g,g0,f9)
else B.a.q(g,f9)
case 4:o.length===m||(0,A.j)(o),++i
s=3
break
case 5:t.cx=t.bd(t.aH()[1]<=a?B.W:B.C)
case 1:return 0
case 2:return g1.c=q.at(-1),3}}}},
bi(b3,b4,b5){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1,a2,a3,a4,a5,a6,a7,a8,a9,b0,b1,b2
u.Q.a(b4)
t=b3.a
s=t.e
r=new Float64Array(s)
q=A.A(u.S,u.i)
for(p=b4.length,o=this.x,n=this.a.a.a,m=n.length,t=t.c,l=0,k=0,j=0;j<b4.length;b4.length===p||(0,A.j)(b4),++j){i=b4[j]
h=i.a
g=i.b
if(!(h<m))return A.a(n,h)
f=n[h]
e=f.r.a
d=t.h(0,h)
d.toString
b3.gJ().w.h(0,h).toString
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
d=q.h(0,h)
if(d==null)d=0
q.m(0,h,d+a6)}return new A.eJ(l,k,q.a===0?1:new A.aj(q,q.$ti.i("aj<2>")).cL(0,B.I),r)},
c8(a,b){return this.bi(a,b,!0)},
aH(){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b
for(t=this.r,s=t.length,r=this.x,q=0,p=0,o=0;o<t.length;t.length===s||(0,A.j)(t),++o){n=t[o]
for(m=n.c,l=m.length,k=n.a,j=r.length,i=n.b,h=i.d,g=h.length,f=0,e=0;e<l;++e){if(!(k<j))return A.a(r,k)
d=r[k]
if(!(e<d.length))return A.a(d,e)
d=d[e]
c=m[e]
if(!(e<g))return A.a(h,e)
b=(d-c)/h[e]
f+=b*b}q+=0.5*i.c*f
p=Math.max(p,Math.sqrt(f))}return A.b([q,p],u.n)},
c7(a5,a6,a7){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1,a2,a3,a4
u.Q.a(a6)
for(t=a6.length,s=a7.length,r=this.a.a.a,q=r.length,p=a5.a.c,o=0,n=0;n<a6.length;a6.length===t||(0,A.j)(a6),++n){m=a6[n]
l=m.a
if(!(l<q))return A.a(r,l)
k=r[l]
j=p.h(0,l)
j.toString
i=a5.gJ().w.h(0,l)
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
bd(a){this.aH()
this.cy.toString
return new A.dL()},
aI(a,b){return new A.av(this.ce(a,b),u.p)},
ce(a,b){var t=this
return function(){var s=a,r=b
var q=0,p=2,o=[],n,m,l,k,j,i,h,g,f,e,d,c,a0,a1,a2,a3,a4,a5,a6,a7,a8,a9,b0,b1,b2,b3,b4,b5,b6,b7,b8,b9,c0,c1,c2,c3,c4,c5,c6,c7,c8,c9,d0,d1,d2,d3,d4,d5,d6,d7,d8,d9,e0,e1
return function $async$aI(e2,e3,e4){if(e3===1){o.push(e4)
q=p}for(;;)A:switch(q){case 0:t.CW=t.ay=null
n=s.a
m=t.x
if(!t.aa(s,m,!1)){m=t.F()
t.ay=m==null?B.h:m
t.CW=t.ax
q=1
break}q=3
return e2.b=0,1
case 3:l=t.b
k=l.c
j=A.bt(m,!0,u.q)
for(i=n.b,h=i.length,g=0;g<i.length;i.length===h||(0,A.j)(i),++g){f=i[g]
e=s.gJ().y.h(0,f)
e.toString
B.a.m(j,f,e)}h=l.f
e=t.a.a.a
d=e.length
c=n.c
a0=t.c
a1=s.d
a2=l.b
a3=l.d
a4=t.gaJ()
l=l.e
a5=s.c
a6=2
a7=B.u
a8=0
case 4:if(!(a8<r&&!(t.a0(s,!1)<=1))){q=5
break}a9=t.F()
if(a9!=null){t.ay=a9
q=1
break}if(n.e===0){a7=B.o
q=5
break}if(!t.aa(s,m,!0)){m=t.F()
t.ay=m==null?B.h:m
t.CW=t.ax
q=1
break}++t.id
b0=s.gJ()
b1=b0.a
b2=b0.e
b1.Z(a1,b2)
b3=b0.d
b1.bB(b3)
for(b4=0,b5=1e-12,b6=0;b7=n.e,b6<b7;++b6){if(!(b6<b2.length)){A.a(b2,b6)
q=1
break A}b4=Math.max(b4,Math.abs(b2[b6]))
if(!(b6<b3.length)){A.a(b3,b6)
q=1
break A}b5=Math.max(b5,b3[b6])}B.d.a1(b3,0,b7,b5)
b8=0.5*A.bE(a1,a1)
if(!isFinite(b8)||!isFinite(b4)||B.d.W(b3,new A.eS())){a7=B.h
q=5
break}if(b4<=l){a7=B.o
q=5
break}++t.fy
b9=a0.a7(b1,a1,k,b3,a2,a3,a4)
t.go=t.go+b9.c
a9=t.F()
if(a9!=null){t.ay=a9
q=1
break}b3=b9.a
q=b3!==B.e?7:8
break
case 7:if(b3===B.m){t.ay=B.a3
q=1
break}k*=a6
a6*=2
a7=b3===B.l?B.u:B.h
if(!isFinite(k)||k>1e30){q=5
break}q=9
return e2.b=0,1
case 9:q=6
break
case 8:b3=b0.f
b7=b9.b
B.d.L(b3,0,b7)
for(c0=i.length,c1=b7.length,c2=!0,g=0;g<i.length;i.length===c0||(0,A.j)(i),++g){f=i[g]
if(!(f>=0&&f<d)){A.a(e,f)
q=1
break A}c3=e[f]
c4=c.h(0,f)
c4.toString
c5=b0.x.h(0,f)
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
break A}c6.bC(c9,c5,j[f])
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
break A}d6=B.n.aM(d5,d6,d2[d0])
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
break A}c2=B.w.am(c2,c6.ah(j[f]))}if(A.X(b3)<=h){a7=B.o
q=5
break}d8=!1
if(c2&&t.bb(s,j,!1,!0)){b7=b0.c
d9=0.5*A.bE(b7,b7)
c0=b0.r
b1.a2(b3,c0)
e0=-A.bE(b2,b3)-0.5*A.bE(c0,c0)
e1=e0>0?(b8-d9)/e0:-1
if(isFinite(d9))if(!(t.a0(s,!0)<=1)){b1=d9<b8&&e1>0.0001
d8=b1}else d8=!0
if(d8){for(b1=i.length,g=0;g<i.length;i.length===b1||(0,A.j)(i),++g){f=i[g]
if(!(f>=0&&f<m.length)){A.a(m,f)
q=1
break A}b2=m[f]
if(!(f<j.length)){A.a(j,f)
q=1
break A}B.d.L(b2,0,j[f])}B.d.L(a5,0,b0.b)
B.d.L(a1,0,b7)
k=B.n.aM(k*Math.max(0.3333333333333333,1-Math.pow(2*e1-1,3)),1e-15,1e30)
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
case 5:if(!(t.a0(s,!1)<=1)){t.ay=a7
t.CW="Required equations remain outside tolerance; local nonconvergence does not prove infeasibility."}case 1:return 0
case 2:return e2.c=o.at(-1),3}}}},
bb(b7,b8,b9,c0){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1,a2,a3,a4,a5,a6,a7,a8,a9,b0,b1,b2,b3,b4,b5,b6=this
u.E.a(b8)
t=c0?b7.gJ().b:b7.c
s=c0?b7.gJ().c:b7.d
b6.ax=null
try{if(b9)for(a3=b7.a.b,a4=a3.length,a5=b6.a.a.a,a6=0;a6<a3.length;a3.length===a4||(0,A.j)(a3),++a6){r=a3[a6]
a7=B.a.h(a5,r)
a8=B.a.h(b8,r)
a9=b7.gJ().w.h(0,r)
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
p=B.a.h(a3,q)
a9=p.a
if(!(a9>=0&&a9<a8))return A.a(a4,a9)
o=a4[a9]
a9=b7.gJ()
n=B.a.h(a9.z,q)
m=B.a.h(a9.Q,q)
l=0
for(;;){b0=l
b1=J.y(n)
if(typeof b0!=="number")return b0.A()
if(!(b0<b1))break
b0=l
b1=B.a.h(p.b,l)
if(!(b1<b8.length))return A.a(b8,b1)
J.a8(n,b0,b8[b1])
if(b9)B.d.a1(J.c(m,l),0,J.c(m,l).length,0)
b0=l
if(typeof b0!=="number")return b0.k()
l=b0+1}k=B.a.h(a9.as,q)
J.iL(k,0,J.y(k),0/0)
if(o instanceof A.b7){b0=o.a
b1=o.c
b2=o.r
b3=b9?m:null
b4=p.e
A.i8(b0,b1,b2,n,k,b3,p.f,b4)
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
J.a8(t,i,J.c(k,j))
J.a8(s,i,J.c(k,j)/B.a.h(o.f,j))
if(!isFinite(J.c(s,i))){b6.ax="Non-finite residual in "+o.a+"."
return!1}if(a7)break A
h=0
for(;;){b0=h
b1=J.y(n)
if(typeof b0!=="number")return b0.A()
if(!(b0<b1))break
B:{g=B.a.h(p.b,h)
f=B.a.h(a5,g)
if(f.c)break B
b0=a9.w.h(0,g)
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
if(typeof b2!=="number")return b2.j()
if(typeof b3!=="number")return A.z(b3)
b4=a0
if(typeof b4!=="number")return A.z(b4)
b4=b2*b3+b4
if(b4>>>0!==b4||b4>=b1.length)return A.a(b1,b4)
b4=b1[b4]
b1=a0
b3=c
if(typeof b1!=="number")return b1.j()
if(typeof b3!=="number")return A.z(b3)
b2=b
if(typeof b2!=="number")return A.z(b2)
b2=J.c(e,b1*b3+b2)
if(typeof b0!=="number")return b0.k()
a=b0+b4*b2
b0=a0
if(typeof b0!=="number")return b0.k()
a0=b0+1}b0=a
b1=B.a.h(f.f,b)
if(typeof b0!=="number")return b0.j()
a1=b0*b1/B.a.h(o.f,j)
if(!isFinite(a1)){b6.ax="Non-finite Jacobian in "+o.a+"."
return!1}b0=a9.a
b1=B.E.h(b0.c,i)
b2=B.a.h(p.d,h)
b3=b
if(typeof b3!=="number")return A.z(b3)
B.d.m(b0.e,b1+b2+b3,a1)
b0=b
if(typeof b0!=="number")return b0.k()
b=b0+1}}b0=h
if(typeof b0!=="number")return b0.k()
h=b0+1}}b0=j
if(typeof b0!=="number")return b0.k()
j=b0+1}a9=q
if(typeof a9!=="number")return a9.k()
q=a9+1}if(!c0)b7.r=!0
return!0}catch(b5){a2=A.cx(b5)
b6.ax="Residual evaluation failed: "+A.m(a2)
return!1}},
aa(a,b,c){return this.bb(a,b,c,!1)},
a0(a,b){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d=b?a.gJ().b:a.c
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
c4(a){return this.a0(a,!1)},
av(a9,b0){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1,a2=this,a3=a9.a,a4=A.b([],u.s),a5=a3.e,a6=a2.b,a7=a6.w,a8=a5<=a7&&a3.f*a5<=a6.x
if(!a8)a9.f=null
if(a5===0||a3.f===0)t=0
else if(b0&&a8){s=a9.f
if(s!=null){a5=a9.gJ()
a5=s.b===a6.r&&s.c===a7&&s.d===a6.x&&A.ih(s.a,a5.a.e)}else a5=!1
if(a5){t=s.e
B.a.B(a4,s.f);++a2.ok}else{a5=a9.gJ().a
r=a5.cN();++a2.k4
q=a6.r
p=a2.gaJ()
o=A.im(r,a3.f,a3.e,q,p)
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
d=A.im(l,a3.e,a3.f,q,p)
n=d!=null&&d.a===t
if(n){p=d.b
c=A.aP(p,A.D(p).c)
for(p=a3.d,m=p.length,k=a2.a.a.b,j=k.length,b=0;b<p.length;p.length===m||(0,A.j)(p),++b){a=p[b]
h=a.a
if(!(h>=0&&h<j))return A.a(k,h)
a0=k[h]
for(h=a0.c,f=a.c,a1=!0,i=0;i<h;++i)a1=B.w.am(a1,!c.X(0,f+i))
if(a1)B.a.q(a4,a0.a)}}}if(n){t.toString
a9.f=new A.eK(new Float64Array(A.V(a5.e)),q,a7,a6.x,t,A.x(a4,u.N))}}}else t=null
a5=u.N
A.x(J.iQ(a3.b,new A.eM(a2),u.z),a5)
a6=a3.d
a7=A.D(a6)
A.x(new A.a4(a6,a7.i("@(1)").a(new A.eN(a2)),a7.i("a4<1,@>")),a5)
a7=a3.e
A.x(a4,a5)
a2.c4(a9)
return new A.b_(a3.a,a7,t)},
M(a7,a8){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1,a2,a3,a4=this,a5=a4.a,a6=a4.f
if(a5.w!==a6)a7=B.D
t=a4.z
if(t.b==null)t.b=$.e3.$0()
if(a4.cy!=null)s=a4.cx==null||a7!==B.k
else s=!1
if(s){switch(a7.a){case 0:s=B.C
break
case 1:s=B.Y
break
case 2:s=B.Z
break
case 3:s=B.a_
break
case 4:s=B.X
break
case 5:s=B.a0
break
case 6:s=B.a1
break
default:s=null}a4.cx=a4.bd(s)}s=u.N
r=u.H
q=A.A(s,r)
for(p=a5.a,o=p.r,n=o.length,m=p.b,l=m.length,k=u.i,j=a4.as,i=0;i<o.length;o.length===n||(0,A.j)(o),++i){h=o[i]
g=h.a
if(!j.X(0,g))continue
f=a5.d
f===$&&A.Z()
if(!(g<f.length))return A.a(f,g)
e=f[g]
for(g=h.d,f=g.length,d=e.c,c=d.length,b=0;b<g.length;g.length===f||(0,A.j)(g),++b){a=g[b]
a0=a.a
if(!(a0>=0&&a0<l))return A.a(m,a0)
a1=m[a0]
a0=a.c
a2=A.bt(new Float64Array(d.subarray(a0,A.jL(a0,a0+a1.c,c))),!1,k)
a2.$flags=3
q.m(0,a1.a,a2)}}o=a4.x
n=A.kg(p,o)
r=A.fM(q,s,r)
s=a4.Q
m=A.x(s,u.M)
p.gcB()
A.fN(t.gbx(),0)
a4.at=new A.bS(a7,n,r,m)
if(a5.w!==a6)return
if(a7===B.k){a5.sbZ(A.fb(o))
a5.b=u.E.a(A.fb(o))
a5.e.cM(a4.y)
a5.r=a4.b
for(a6=s.length,a5=a5.f,i=0;i<s.length;s.length===a6||(0,A.j)(s),++i){a3=s[i]
a5.m(0,a3.a,a3)}}else{a6=a5.c
if(a6!=null){a5.b=u.E.a(A.fb(a6))
a5.e.B(0,a4.y)}}},
a_(a){return this.M(a,null)}}
A.eO.prototype={
$1(a){return this.a.c.N(u.ez.a(a).a)},
$S:23}
A.eP.prototype={
$1(a){return!isFinite(a)},
$S:1}
A.eR.prototype={
$0(){var t,s,r,q,p,o,n,m,l=this
for(t=l.b.b,s=t.length,r=l.a.x,q=l.c,p=0;p<t.length;t.length===s||(0,A.j)(t),++p){o=t[p]
if(!(o>=0&&o<r.length))return A.a(r,o)
n=r[o]
m=q.h(0,o)
m.toString
B.d.L(n,0,m)}t=l.d
B.d.L(t.c,0,l.e)
B.d.L(t.d,0,l.f)},
$S:8}
A.eQ.prototype={
$1(a){return u.M.a(a).a===this.a.a},
$S:24}
A.eS.prototype={
$1(a){return!isFinite(a)},
$S:1}
A.eM.prototype={
$1(a){var t
A.t(a)
t=this.a.a.a.a
if(!(a>=0&&a<t.length))return A.a(t,a)
return t[a].a},
$S:25}
A.eN.prototype={
$1(a){var t=this.a.a.a.b,s=u.e8.a(a).a
if(!(s>=0&&s<t.length))return A.a(t,s)
return t[s].a},
$S:26}
A.an.prototype={
gC(){var t=this,s=A.b([t.c],u.s),r=t.d
if(r!=null)s.push(r)
if(t.e!=null)s.push("c"+t.a)
return s}}
A.d6.prototype={
gao(){var t,s,r,q,p,o=u.i,n=A.T(3,1/0,!1,o),m=A.T(3,-1/0,!1,o)
for(o=this.a,o=new A.S(o,o.r,o.e,A.k(o).i("S<2>")),t=1;o.l();){s=o.d
for(r=0;q=s.length,r<q;++r){if(!(r<3))return A.a(n,r)
p=n[r]
if(!(r<q))return A.a(s,r)
B.a.m(n,r,Math.min(p,s[r]))
p=m[r]
if(!(r<s.length))return A.a(s,r)
B.a.m(m,r,Math.max(p,s[r]))
t=Math.max(t,m[r]-n[r])}}for(o=this.b,o=new A.S(o,o.r,o.e,A.k(o).i("S<2>"));o.l();){s=o.d
if(s.b==="circle"){s=s.e
s.toString
t=Math.max(t,s)}}return t},
aq(a){var t,s,r,q,p,o,n,m,l=this.a,k=l.h(0,a.c)
k.toString
if(a.b==="circle"){l=A.O(k,u.i)
k=a.e
k.toString
l.push(k)
return l}l=l.h(0,a.d)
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
bm(a,b){var t,s,r,q,p,o,n
u.H.a(a)
t=this.a
s=t.h(0,b.c)
s.toString
r=t.h(0,b.d)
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
for(t=this.c,s=t.length,r=0;r<t.length;t.length===s||(0,A.j)(t),++r)p.push(this.b9(t[r],1e-8,q))
return p},
b9(b1,b2,b3){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f,e,d,c,b,a,a0,a1,a2,a3,a4,a5,a6=this,a7="a",a8="b",a9="curve",b0="point"
u.P.a(b1)
t=A.G(b1.h(0,"kind"))
s=new A.ev(a6,b1)
r=new A.ez(b1)
q=new A.ew("r"+A.m(b1.h(0,"id")),b2)
p=new A.eA()
o=new A.ey()
n="v"+A.m(b1.h(0,"id"))
switch(t){case"horizontal":case"vertical":m=t==="horizontal"?1:0
return q.$3(A.b([r.$1(a7),r.$1(a8)],u.s),1,new A.ed(m))
case"parallel":case"perpendicular":l=A.O(s.$1(a7).gC(),u.N)
B.a.B(l,s.$1(a8).gC())
return q.$4$tolerance(l,1,new A.ee(t),b3)
case"collinear":l=A.O(s.$1(a7).gC(),u.N)
B.a.B(l,s.$1(a8).gC())
return q.$3(l,2,new A.ef(o))
case"equal":k=s.$1(a7)
j=s.$1(a8)
i=k.gC().length
l=A.O(k.gC(),u.N)
B.a.B(l,j.gC())
return q.$3(l,1,new A.en(k,p,j,i))
case"concentric":k=s.$1(a7)
j=s.$1(a8)
i=k.gC().length
l=A.O(k.gC(),u.N)
B.a.B(l,j.gC())
return q.$3(l,2,new A.eo(p,k,j,i))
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
d=g.b==="circle"||h.b==="circle"?null:A.j2(new A.am(f,u.bB.a(new A.ep(l)),u.cc),u.N)
if(d!=null){c=B.a.Y(f,d)
g=A.O(l.a.gC(),u.N)
B.a.B(g,l.b.gC())
return q.$4$tolerance(g,1,new A.eq(l,c,p,i),b3)}g=l.a
if(g.b==="line"){b=a6.bm(a6.aq(l.b),l.a)
g=A.O(l.a.gC(),u.N)
B.a.B(g,l.b.gC())
return q.$3(g,1,new A.er(l,p,i,o,b))}a=a6.aq(g)
a0=a6.aq(l.b)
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
f=A.O(l.a.gC(),u.N)
B.a.B(f,l.b.gC())
return q.$3(f,1,new A.es(l,p,i,Math.abs(a1-h-g)<=Math.abs(a1-Math.abs(h-g)),a2))
case"on":a3=s.$1(a9)
l=A.b([r.$1(b0)],u.s)
B.a.B(l,a3.gC())
return q.$3(l,1,new A.et(a3,o,p))
case"midpoint":a3=s.$1(a9)
l=A.b([r.$1(b0)],u.s)
B.a.B(l,a3.gC())
return q.$3(l,2,new A.eu(a3))
case"symmetric":l=A.b([r.$1(a7),r.$1(a8)],u.s)
B.a.B(l,s.$1("about").gC())
return q.$3(l,2,new A.eg(o))
case"fix":l=A.b([],u.n)
for(g=u.j.a(b1.h(0,"at")),h=g.length,a4=0;a4<g.length;g.length===h||(0,A.j)(g),++a4)l.push(A.J(g[a4]))
return q.$3(A.b([r.$1(b0)],u.s),2,new A.eh(l))
case"distance":return q.$3(A.b([r.$1(a7),r.$1(a8),n],u.s),1,new A.ei())
case"distance-x":case"distance-y":m=t==="distance-x"?0:1
l=a6.a
g=l.h(0,r.$1(a8))
if(!(m<g.length))return A.a(g,m)
g=g[m]
l=l.h(0,r.$1(a7))
if(!(m<l.length))return A.a(l,m)
b=g<l[m]?-1:1
return q.$3(A.b([r.$1(a7),r.$1(a8),n],u.s),1,new A.ej(m,b))
case"line-distance":a3=s.$1(a9)
l=a6.a.h(0,r.$1(b0))
l.toString
b=a6.bm(l,a3)
l=A.b([r.$1(b0)],u.s)
B.a.B(l,a3.gC())
l.push(n)
return q.$3(l,1,new A.ek(o,b))
case"radius":case"diameter":a3=s.$1(a9)
i=a3.gC().length
a5=t==="diameter"?0.5:1
l=A.O(a3.gC(),u.N)
l.push(n)
return q.$3(l,1,new A.el(p,a3,i,a5))
case"angle":k=s.$1(a7)
j=s.$1(a8)
l=new A.eB(a6)
a=l.$1(k)
a0=l.$1(j)
l=a.length
if(0>=l)return A.a(a,0)
g=a[0]
if(1>=a0.length)return A.a(a0,1)
h=a0[1]
if(1>=l)return A.a(a,1)
b=g*h-a[1]*a0[0]<0?-1:1
l=A.O(k.gC(),u.N)
B.a.B(l,j.gC())
l.push(n)
return q.$4$tolerance(l,1,new A.em(b),b3)}throw A.d(A.fO("Unknown rule "+t))},
gcF(){var t,s,r,q,p,o,n=A.hD(this.a,u.N,u.H)
for(t=this.b,t=new A.S(t,t.r,t.e,A.k(t).i("S<2>")),s=u.n;t.l();){r=t.d
q=r.e
if(q!=null)n.m(0,"c"+r.a,A.b([q],s))}for(t=this.c,r=t.length,p=0;p<t.length;t.length===r||(0,A.j)(t),++p){o=t[p]
if(o.h(0,"value")!=null)n.m(0,"v"+A.m(o.h(0,"id")),A.b([A.J(o.h(0,"value"))],s))}return n},
bA(a){var t,s,r,q,p,o,n,m,l,k,j,i,h,g,f=this,e=null
u.O.a(a)
t=f.gao()
s=A.b([],u.bE)
for(r=f.a,q=new A.a2(r,A.k(r).i("a2<1,2>")).gv(0);q.l();){p=q.d
s.push(A.aK(!1,p.a,e,e,e,e,p.b))}for(q=f.b,q=new A.S(q,q.r,q.e,A.k(q).i("S<2>")),o=u.n,n=1/t;q.l();){m=q.d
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
s.push(A.aK(!1,"c"+l,j,e,A.b([n],o),i,k))}}for(q=f.c,n=q.length,h=0;h<q.length;q.length===n||(0,A.j)(q),++h){g=q[h]
if(g.h(0,"value")!=null)s.push(A.aK(!0,"v"+A.m(g.h(0,"id")),e,e,e,e,A.b([A.J(g.h(0,"value"))],o)))}for(q=J.a7(a),o=q.gv(a);o.l();){n=o.gt()
m=r.h(0,n)
m.toString
s.push(A.aK(!0,"t"+n,e,e,e,e,m))}o=u.y
n=A.O(f.cm(t),o)
for(q=q.gv(a),m=u.s;q.l();){l=q.gt()
n.push(A.d5(new A.eC(),"h"+l,A.b([l,"t"+l],m),r.h(0,l).length,1,e,1e-8,e))}return new A.cM(A.x(s,u.Y),A.x(n,o))},
cE(){return this.bA(B.v)}}
A.ev.prototype={
$1(a){var t=this.a.b.h(0,A.G(this.b.h(0,a)))
t.toString
return t},
$S:27}
A.ez.prototype={
$1(a){return"p"+A.m(this.a.h(0,a))},
$S:3}
A.ew.prototype={
$4$tolerance(a,b,c,d){var t,s,r,q
u.k.a(a)
u.v.a(c)
t=A.aP(a,A.D(a).c)
s=A.O(t,A.k(t).c)
t=A.b([],u.t)
for(r=a.length,q=0;q<a.length;a.length===r||(0,A.j)(a),++q)t.push(B.a.Y(s,a[q]))
r=d==null?this.b:d
return A.fQ(new A.ex(c,t),this.a,s,b,r)},
$3(a,b,c){return this.$4$tolerance(a,b,c,null)},
$S:7}
A.ex.prototype={
$1(a){var t,s,r,q,p
u.V.a(a)
t=A.b([],u.h)
for(s=this.b,r=s.length,q=0;q<s.length;s.length===r||(0,A.j)(s),++q){p=s[q]
if(!(p>=0&&p<a.length))return A.a(a,p)
t.push(a[p])}return this.a.$1(t)},
$S:0}
A.eA.prototype={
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
n=A.C(p,q)
m=o.bD(-1).p(0,o).j(0,0.25)
t=a.e
t.toString
l=t<0?-1:1
if(0>=q.length)return A.a(q,0)
t=q[0]
if(0>=p.length)return A.a(p,0)
t=t.k(0,p[0]).j(0,0.5)
if(1>=n.length)return A.a(n,1)
t=t.p(0,n[1].j(0,m))
if(1>=q.length)return A.a(q,1)
s=q[1]
if(1>=p.length)return A.a(p,1)
s=s.k(0,p[1]).j(0,0.5)
if(0>=n.length)return A.a(n,0)
r=u.W
s=A.b([t,s.k(0,n[0].j(0,m))],r)
t=n.length
if(0>=t)return A.a(n,0)
k=n[0]
if(1>=t)return A.a(n,1)
return new A.bd(s,A.a9(A.b([k,n[1]],r)).j(0,o.k(0,o.bD(-1))).j(0,0.25*l))},
$S:30}
A.ey.prototype={
$3(a,b,c){var t=u.gN
t.a(a)
t.a(b)
return A.fc(A.L(A.C(t.a(c),b)),A.C(a,b))},
$S:31}
A.ed.prototype={
$1(a){var t,s,r
u.V.a(a)
if(1>=a.length)return A.a(a,1)
t=a[1]
s=this.a
if(!(s<t.length))return A.a(t,s)
t=t[s]
r=a[0]
if(!(s<r.length))return A.a(r,s)
return A.b([t.p(0,r[s])],u.W)},
$S:0}
A.ee.prototype={
$1(a){var t,s
u.V.a(a)
if(1>=a.length)return A.a(a,1)
t=A.L(A.C(a[1],a[0]))
if(3>=a.length)return A.a(a,3)
s=A.L(A.C(a[3],a[2]))
return A.b([this.a==="parallel"?A.fc(t,s):A.fd(t,s)],u.W)},
$S:0}
A.ef.prototype={
$1(a){var t,s
u.V.a(a)
t=this.a
if(2>=a.length)return A.a(a,2)
s=t.$3(a[2],a[0],a[1])
if(3>=a.length)return A.a(a,3)
return A.b([s,t.$3(a[3],a[0],a[1])],u.W)},
$S:0}
A.en.prototype={
$1(a){var t,s,r,q,p,o,n=this
u.V.a(a)
t=n.a
if(t.b==="line"){if(1>=a.length)return A.a(a,1)
s=A.C(a[1],a[0])
if(3>=a.length)return A.a(a,3)
r=A.C(a[3],a[2])
t=s.length
if(0>=t)return A.a(s,0)
q=s[0]
if(1>=t)return A.a(s,1)
t=u.W
q=A.a9(A.b([q,s[1]],t))
p=r.length
if(0>=p)return A.a(r,0)
o=r[0]
if(1>=p)return A.a(r,1)
return A.b([q.p(0,A.a9(A.b([o,r[1]],t)))],t)}q=n.b
return A.b([q.$3(t,a,0).b.p(0,q.$3(n.c,a,n.d).b)],u.W)},
$S:0}
A.eo.prototype={
$1(a){var t,s=this
u.V.a(a)
t=s.a
return A.C(t.$3(s.b,a,0).a,t.$3(s.c,a,s.d).a)},
$S:0}
A.ep.prototype={
$1(a){var t
A.G(a)
t=this.a.b
return a===t.c||a===t.d},
$S:32}
A.eq.prototype={
$1(a){var t,s,r,q,p=this
u.V.a(a)
t=p.b
if(!(t>=0&&t<a.length))return A.a(a,t)
s=a[t]
t=p.c
r=p.a
q=A.L(A.C(s,t.$3(r.b,a,p.d).a))
r=r.a
if(r.b==="line"){if(1>=a.length)return A.a(a,1)
return A.b([A.fd(A.L(A.C(a[1],a[0])),q)],u.W)}return A.b([A.fc(A.L(A.C(s,t.$3(r,a,0).a)),q)],u.W)},
$S:0}
A.er.prototype={
$1(a){var t,s,r,q,p,o=this
u.V.a(a)
t=o.b.$3(o.a.b,a,o.c)
s=t.a
r=t.b
q=a.length
if(0>=q)return A.a(a,0)
p=a[0]
if(1>=q)return A.a(a,1)
return A.b([J.dm(o.d.$3(s,p,a[1]),o.e).p(0,r)],u.W)},
$S:0}
A.es.prototype={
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
l=A.C(q,n)
s=l.length
if(0>=s)return A.a(l,0)
t=l[0]
if(1>=s)return A.a(l,1)
s=u.W
t=A.a9(A.b([t,l[1]],s))
return A.b([t.p(0,k.d?p.k(0,m):p.p(0,m).j(0,k.e))],s)},
$S:0}
A.et.prototype={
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
n=A.C(a[0],p)
t=n.length
if(0>=t)return A.a(n,0)
s=n[0]
if(1>=t)return A.a(n,1)
t=u.W
return A.b([A.a9(A.b([s,n[1]],t)).p(0,o)],t)},
$S:0}
A.eu.prototype={
$1(a){var t,s,r,q,p,o,n,m
u.V.a(a)
t=a.length
if(1>=t)return A.a(a,1)
s=a[1]
if(2>=t)return A.a(a,2)
r=a[2]
q=A.C(r,s)
if(0>=s.length)return A.a(s,0)
t=s[0]
if(0>=r.length)return A.a(r,0)
t=t.k(0,r[0]).j(0,0.5)
if(1>=s.length)return A.a(s,1)
p=s[1]
if(1>=r.length)return A.a(r,1)
o=u.W
n=A.b([t,p.k(0,r[1]).j(0,0.5)],o)
if(this.a.b==="line"){if(0>=a.length)return A.a(a,0)
return A.C(a[0],n)}if(3>=a.length)return A.a(a,3)
t=a[3]
if(0>=t.length)return A.a(t,0)
m=t[0]
t=a[0]
if(0>=t.length)return A.a(t,0)
t=t[0].p(0,n[0])
if(1>=q.length)return A.a(q,1)
t=t.p(0,q[1].j(0,m).j(0,0.5))
if(0>=a.length)return A.a(a,0)
p=a[0]
if(1>=p.length)return A.a(p,1)
p=p[1].p(0,n[1])
if(0>=q.length)return A.a(q,0)
return A.b([t,p.k(0,q[0].j(0,m).j(0,0.5))],o)},
$S:0}
A.eg.prototype={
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
p=J.iI(q,t.$3(s,p,a[3]))
if(3>=a.length)return A.a(a,3)
s=A.L(A.C(a[3],a[2]))
if(1>=a.length)return A.a(a,1)
return A.b([p,A.fd(s,A.C(a[1],a[0]))],u.W)},
$S:0}
A.eh.prototype={
$1(a){var t,s,r
u.V.a(a)
if(0>=a.length)return A.a(a,0)
t=a[0]
if(0>=t.length)return A.a(t,0)
t=t[0]
s=this.a
if(0>=s.length)return A.a(s,0)
t=t.p(0,s[0])
if(0>=a.length)return A.a(a,0)
r=a[0]
if(1>=r.length)return A.a(r,1)
r=r[1]
if(1>=s.length)return A.a(s,1)
return A.b([t,r.p(0,s[1])],u.W)},
$S:0}
A.ei.prototype={
$1(a){var t,s,r,q
u.V.a(a)
if(1>=a.length)return A.a(a,1)
t=A.C(a[1],a[0])
s=t.length
if(0>=s)return A.a(t,0)
r=t[0]
if(1>=s)return A.a(t,1)
s=u.W
r=A.a9(A.b([r,t[1]],s))
if(2>=a.length)return A.a(a,2)
q=a[2]
if(0>=q.length)return A.a(q,0)
return A.b([r.p(0,q[0])],s)},
$S:0}
A.ej.prototype={
$1(a){var t,s,r
u.V.a(a)
if(1>=a.length)return A.a(a,1)
t=a[1]
s=this.a
if(!(s<t.length))return A.a(t,s)
t=t[s]
r=a[0]
if(!(s<r.length))return A.a(r,s)
s=t.p(0,r[s]).j(0,this.b)
if(2>=a.length)return A.a(a,2)
r=a[2]
if(0>=r.length)return A.a(r,0)
return A.b([s.p(0,r[0])],u.W)},
$S:0}
A.ek.prototype={
$1(a){var t,s,r
u.V.a(a)
t=a.length
if(0>=t)return A.a(a,0)
s=a[0]
if(1>=t)return A.a(a,1)
r=a[1]
if(2>=t)return A.a(a,2)
r=J.dm(this.a.$3(s,r,a[2]),this.b)
if(3>=a.length)return A.a(a,3)
s=a[3]
if(0>=s.length)return A.a(s,0)
return A.b([r.p(0,s[0])],u.W)},
$S:0}
A.el.prototype={
$1(a){var t,s,r=this
u.V.a(a)
t=r.a.$3(r.b,a,0).b
s=r.c
if(!(s<a.length))return A.a(a,s)
s=a[s]
if(0>=s.length)return A.a(s,0)
return A.b([t.p(0,s[0].j(0,r.d))],u.W)},
$S:0}
A.eB.prototype={
$1(a){var t,s,r=this.a.a,q=a.d,p=r.h(0,q)
if(0>=p.length)return A.a(p,0)
p=p[0]
t=a.c
s=r.h(0,t)
if(0>=s.length)return A.a(s,0)
s=s[0]
q=r.h(0,q)
if(1>=q.length)return A.a(q,1)
q=q[1]
t=r.h(0,t)
if(1>=t.length)return A.a(t,1)
return A.b([p-s,q-t[1]],u.n)},
$S:33}
A.em.prototype={
$1(a){var t,s,r,q,p
u.V.a(a)
if(1>=a.length)return A.a(a,1)
t=A.L(A.C(a[1],a[0]))
if(3>=a.length)return A.a(a,3)
s=A.L(A.C(a[3],a[2]))
r=A.fc(t,s).j(0,this.a).aL(A.fd(t,s))
if(4>=a.length)return A.a(a,4)
q=a[4]
if(0>=q.length)return A.a(q,0)
p=r.p(0,q[0].j(0,0.017453292519943295))
while(p.a>3.141592653589793)p=p.p(0,6.283185307179586)
while(p.a<-3.141592653589793)p=p.k(0,6.283185307179586)
return A.b([p],u.W)},
$S:0}
A.eC.prototype={
$1(a){var t,s
u.V.a(a)
t=a.length
if(0>=t)return A.a(a,0)
s=a[0]
if(1>=t)return A.a(a,1)
return A.C(s,a[1])},
$S:0}
A.fy.prototype={
$2(a,b){var t,s,r,q
A.G(a)
t=A.b([],u.n)
for(u.j.a(b),r=b.length,q=0;q<b.length;b.length===r||(0,A.j)(b),++q){s=b[q]
J.ag(t,A.J(s))}return new A.w("p"+a,t,u.d8)},
$S:34}
A.fB.prototype={
$2$wish(a,b){var t,s,r,q,p,o,n,m,l,k,j=this
u.O.a(a)
t=A.ke(j.b,j.c,a)
for(o=j.a.a,o=new A.a2(o,A.k(o).i("a2<1,2>")).gv(0),n=j.d;o.l();){m=o.d
m.toString
s=m
m=s.a
l=n.h(0,s.a)
if(l==null)l=s.b
t.aX(m,l)}for(o=J.a7(a),m=o.gv(a);m.l();){r=m.gt()
l=A.m(r)
k=n.h(0,r)
k.toString
t.aX("t"+l,k)}o=o.gH(a)?100:30
q=A.b([],u.u)
if(b)for(n=new A.a2(n,A.k(n).i("a2<1,2>")).gv(0);n.l();){m=n.d
m.toString
p=m
J.ag(q,A.fP(null,p.a,p.b,1))}return t.aZ(new A.bR(o,1000,0.001,1e-8,1e-14,1e-14,1e-10,1,262144),q,j.e)},
$1(a){return this.$2$wish(a,!1)},
$S:35}
A.fz.prototype={
$2(a,b){var t,s
A.G(a)
t=J.hi(u.H.a(b),0,new A.fx(),u.i)
s=t
if(typeof s!=="number")return s.V()
if(s>0.000001)B.a.q(this.a,new A.w(B.i.a3(a,1),t,u.U))},
$S:13}
A.fx.prototype={
$2(a,b){return Math.max(A.ao(a),Math.abs(A.ao(b)))},
$S:4}
A.fA.prototype={
$2(a,b){var t=u.U
t.a(a)
return B.n.T(t.a(b).b,a.b)},
$S:38}
A.fh.prototype={
$2(a,b){return Math.max(A.ao(a),Math.abs(b))},
$S:4}
A.fi.prototype={
$1(a){var t
A.t(a)
t=this.a
if(a!==t.b){t=t.a
if(!(a>=0&&a<t.length))return A.a(t,a)
t=Math.abs(t[a])<0.000001}else t=!0
return t},
$S:2}
A.fj.prototype={
$2(a,b){return A.hw(b,u.S).ab(0,new A.fk(this.a,this.b,a))},
$S:39}
A.fk.prototype={
$1(a){var t
A.t(a)
t=this.b.h(0,this.c)
t.toString
return this.a.X(0,t+a)},
$S:2}
A.dd.prototype={
b9(a,b,c){var t,s,r,q,p,o,n,m,l,k,j,i,h="a",g="b"
u.P.a(a)
t=A.G(a.h(0,"kind"))
s=new A.f3(a)
r=new A.f1(a,b)
q="v"+A.m(a.h(0,"id"))
switch(t){case"along":p=B.a.Y(B.y,A.G(a.h(0,"axis")))
o=A.b([],u.t)
for(n=0;n<3;++n)if(n!==p)o.push(n)
return r.$3(A.b([s.$1(h),s.$1(g)],u.s),2,new A.eT(o))
case"distance":return r.$3(A.b([s.$1(h),s.$1(g),q],u.s),1,new A.eU())
case"distance-x":case"distance-y":case"distance-z":n=B.a.Y(B.y,B.i.a3(t,9))
o=this.a
m=o.h(0,s.$1(g))
if(!(n>=0&&n<m.length))return A.a(m,n)
m=m[n]
o=o.h(0,s.$1(h))
if(!(n<o.length))return A.a(o,n)
l=m<o[n]?-1:1
return r.$3(A.b([s.$1(h),s.$1(g),q],u.s),1,new A.eV(n,l))
case"angle":return r.$4$tolerance(A.b([s.$1(h),s.$1(g),s.$1("c"),q],u.s),1,new A.eW(),c)
case"equal":return r.$3(A.b([s.$1(h),s.$1(g),s.$1("c"),s.$1("d")],u.s),1,new A.eX())
case"parallel":return r.$4$tolerance(A.b([s.$1(h),s.$1(g),s.$1("c"),s.$1("d")],u.s),3,new A.eY(),c)
case"perpendicular":return r.$4$tolerance(A.b([s.$1(h),s.$1(g),s.$1("c"),s.$1("d")],u.s),1,new A.eZ(),c)
case"fix":o=A.b([],u.n)
for(m=u.j.a(a.h(0,"at")),k=m.length,j=0;j<m.length;m.length===k||(0,A.j)(m),++j)o.push(A.J(m[j]))
return r.$3(A.b([s.$1("point")],u.s),3,new A.f_(o))
case"hold":n=B.a.Y(B.y,A.G(a.h(0,"axis")))
i=A.J(a.h(0,"to"))
return r.$3(A.b([s.$1("point")],u.s),1,new A.f0(n,i))}throw A.d(A.fO("Unknown rule "+t))},
cl(a,b){var t,s,r,q,p,o,n,m,l,k,j
u.dm.a(a)
t=this.gao()*0.02
s=b*7
r=A.A(u.N,u.H)
for(q=new A.a2(a,A.k(a).i("a2<1,2>")).gv(0),p=u.n;q.l();){o=q.d
n=o.a
if(B.i.b1(n,"p")){m=A.b([],p)
for(l=o.b,k=l.length,j=0;j<l.length;l.length===k||(0,A.j)(l),++j){++s
m.push(l[j]+t*Math.sin(s*2.399963))}}else m=o.b
r.m(0,n,m)}return r}}
A.f3.prototype={
$1(a){return"p"+A.m(this.a.h(0,a))},
$S:3}
A.f1.prototype={
$4$tolerance(a,b,c,d){var t,s,r,q,p
u.k.a(a)
u.v.a(c)
t=A.aP(a,A.D(a).c)
s=A.O(t,A.k(t).c)
t=A.b([],u.t)
for(r=a.length,q=0;q<a.length;a.length===r||(0,A.j)(a),++q)t.push(B.a.Y(s,a[q]))
r=A.m(this.a.h(0,"id"))
p=d==null?this.b:d
return A.fQ(new A.f2(c,t),"r"+r,s,b,p)},
$3(a,b,c){return this.$4$tolerance(a,b,c,null)},
$S:7}
A.f2.prototype={
$1(a){var t,s,r,q,p
u.V.a(a)
t=A.b([],u.h)
for(s=this.b,r=s.length,q=0;q<s.length;s.length===r||(0,A.j)(s),++q){p=s[q]
if(!(p>=0&&p<a.length))return A.a(a,p)
t.push(a[p])}return this.a.$1(t)},
$S:0}
A.eT.prototype={
$1(a){var t,s,r,q,p,o,n
u.V.a(a)
t=A.b([],u.W)
for(s=this.a,r=s.length,q=0;q<s.length;s.length===r||(0,A.j)(s),++q){p=s[q]
if(1>=a.length)return A.a(a,1)
o=a[1]
if(!(p<o.length))return A.a(o,p)
o=o[p]
n=a[0]
if(!(p<n.length))return A.a(n,p)
t.push(o.p(0,n[p]))}return t},
$S:0}
A.eU.prototype={
$1(a){var t,s
u.V.a(a)
if(1>=a.length)return A.a(a,1)
t=A.a9(A.C(a[1],a[0]))
if(2>=a.length)return A.a(a,2)
s=a[2]
if(0>=s.length)return A.a(s,0)
return A.b([t.p(0,s[0])],u.W)},
$S:0}
A.eV.prototype={
$1(a){var t,s,r
u.V.a(a)
if(1>=a.length)return A.a(a,1)
t=a[1]
s=this.a
if(!(s>=0&&s<t.length))return A.a(t,s)
t=t[s]
r=a[0]
if(!(s<r.length))return A.a(r,s)
s=t.p(0,r[s]).j(0,this.b)
if(2>=a.length)return A.a(a,2)
r=a[2]
if(0>=r.length)return A.a(r,0)
return A.b([s.p(0,r[0])],u.W)},
$S:0}
A.eW.prototype={
$1(a){var t,s,r,q
u.V.a(a)
t=a.length
if(0>=t)return A.a(a,0)
s=a[0]
if(1>=t)return A.a(a,1)
r=A.L(A.C(s,a[1]))
if(2>=a.length)return A.a(a,2)
q=A.L(A.C(a[2],a[1]))
s=A.a9(A.i4(r,q)).aL(A.i6(r,q))
if(3>=a.length)return A.a(a,3)
t=a[3]
if(0>=t.length)return A.a(t,0)
return A.b([s.p(0,t[0].j(0,0.017453292519943295))],u.W)},
$S:0}
A.eX.prototype={
$1(a){var t
u.V.a(a)
if(1>=a.length)return A.a(a,1)
t=A.a9(A.C(a[1],a[0]))
if(3>=a.length)return A.a(a,3)
return A.b([t.p(0,A.a9(A.C(a[3],a[2])))],u.W)},
$S:0}
A.eY.prototype={
$1(a){var t
u.V.a(a)
if(1>=a.length)return A.a(a,1)
t=A.L(A.C(a[1],a[0]))
if(3>=a.length)return A.a(a,3)
return A.i4(t,A.L(A.C(a[3],a[2])))},
$S:0}
A.eZ.prototype={
$1(a){var t
u.V.a(a)
if(1>=a.length)return A.a(a,1)
t=A.L(A.C(a[1],a[0]))
if(3>=a.length)return A.a(a,3)
return A.b([A.i6(t,A.L(A.C(a[3],a[2])))],u.W)},
$S:0}
A.f_.prototype={
$1(a){var t,s,r,q
u.V.a(a)
t=A.b([],u.W)
for(s=this.a,r=0;r<3;++r){if(0>=a.length)return A.a(a,0)
q=a[0]
if(!(r<q.length))return A.a(q,r)
q=q[r]
if(!(r<s.length))return A.a(s,r)
t.push(q.p(0,s[r]))}return t},
$S:0}
A.f0.prototype={
$1(a){var t,s
u.V.a(a)
if(0>=a.length)return A.a(a,0)
t=a[0]
s=this.a
if(!(s>=0&&s<t.length))return A.a(t,s)
return A.b([t[s].p(0,this.b)],u.W)},
$S:0}
A.fI.prototype={
$1(a){var t=this.a,s=t.length
if(!(a>=0&&a<s))return A.a(t,a)
return new A.bN(t[a],t[B.f.bI(a+1,s)])},
$S:40}
A.fD.prototype={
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
return A.b([J.c(t,0).p(0,J.c(s,0).k(0,J.c(r,0)).j(0,0.5)),J.c(t,1).p(0,J.c(s,1).k(0,J.c(r,1)).j(0,0.5))],u.W)},
$S:0}
A.fE.prototype={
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
p=J.c(q,0).p(0,J.c(r,0))
o=J.c(q,1).p(0,J.c(r,1))
i=J.dm(p,p).k(0,J.dm(o,o))
e=Math.sqrt(i.a)
n=i.bq(e,0.5/e)
m=J.c(t,0).k(0,J.c(s,0)).j(0,0.5)
l=J.c(t,1).k(0,J.c(s,1)).j(0,0.5)
k=J.dn(m,J.c(r,0)).j(0,o).p(0,J.dn(l,J.c(r,1)).j(0,p)).aW(0,n)
j=J.c(s,0).p(0,J.c(t,0)).j(0,p).k(0,J.c(s,1).p(0,J.c(t,1)).j(0,o)).aW(0,n)
return A.b([k,j],u.W)},
$S:0}
A.fF.prototype={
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
p=J.c(t,0).k(0,J.c(s,0)).j(0,0.5).p(0,J.c(s,1).p(0,J.c(t,1)).j(0,l))
o=J.c(t,1).k(0,J.c(s,1)).j(0,0.5).k(0,J.c(s,0).p(0,J.c(t,0)).j(0,l))
l=this.c
n=J.c(r,0).k(0,J.c(q,0)).j(0,0.5).p(0,J.c(q,1).p(0,J.c(r,1)).j(0,l))
m=J.c(r,1).k(0,J.c(q,1)).j(0,0.5).k(0,J.c(q,0).p(0,J.c(r,0)).j(0,l))
return A.b([J.dn(p,n),J.dn(o,m)],u.W)},
$S:0}
A.fG.prototype={
$2(a,b){var t,s,r
A.G(a)
u.H.a(b)
if(!B.i.b1(a,"constraint"))return
t=A.jd(B.i.a3(a,10),null)
if(t==null)return
s=J.hi(b,0,new A.fC(),u.i)
r=s
if(typeof r!=="number")return r.V()
if(r>0.000001)B.a.q(this.a,new A.w(t,s,u.B))},
$S:13}
A.fC.prototype={
$2(a,b){return Math.max(A.ao(a),Math.abs(A.ao(b)))},
$S:4}
A.fH.prototype={
$2(a,b){var t=u.B
t.a(a)
return B.n.T(t.a(b).b,a.b)},
$S:41}
A.fs.prototype={
$1(a){return A.kN(A.G(a))},
$S:3}
A.ft.prototype={
$1(a){return A.kO(A.G(a))},
$S:3};(function aliases(){var t=J.aN.prototype
t.bL=t.n
t=A.H.prototype
t.b3=t.aY})();(function installTearOffs(){var t=hunkHelpers._static_2,s=hunkHelpers._static_0,r=hunkHelpers._static_1,q=hunkHelpers._instance_0u,p=hunkHelpers.installStaticTearOff
t(J,"jX","j5",42)
s(A,"k9","jb",9)
r(A,"kq","jM",5)
r(A,"il","ji",10)
q(A.dg.prototype,"gbE","bF",8)
r(A,"kQ","jK",43)
r(A,"kP","jJ",44)
q(A.dc.prototype,"gaJ","cg",22)
p(A,"kK",2,null,["$1$2","$2"],["ir",function(a,b){return A.ir(a,b,u.o)}],29,0)})();(function inheritance(){var t=hunkHelpers.mixin,s=hunkHelpers.inherit,r=hunkHelpers.inheritMany
s(A.B,null)
r(A.B,[A.fT,J.cQ,A.c7,J.aX,A.E,A.e5,A.h,A.ak,A.c0,A.b6,A.bM,A.ai,A.aG,A.bu,A.bG,A.a0,A.b9,A.aR,A.ea,A.e0,A.F,A.dW,A.at,A.S,A.c_,A.al,A.d8,A.f6,A.bg,A.db,A.bb,A.H,A.ct,A.cD,A.cF,A.eH,A.aZ,A.eD,A.cU,A.c8,A.eE,A.cK,A.w,A.c4,A.e9,A.bw,A.cJ,A.o,A.e6,A.Q,A.cG,A.cZ,A.cy,A.dM,A.b0,A.cl,A.d_,A.f5,A.f4,A.dh,A.bz,A.dg,A.de,A.df,A.b5,A.bQ,A.dP,A.bN,A.bP,A.dz,A.cL,A.ay,A.aa,A.cM,A.dp,A.bR,A.bO,A.cN,A.dL,A.b_,A.bS,A.cO,A.bf,A.b8,A.cu,A.f9,A.eK,A.aT,A.eJ,A.dc,A.an,A.d6])
r(J.cQ,[J.bV,J.bW,J.bY,J.bo,J.bq,J.b1,J.aM])
r(J.bY,[J.aN,J.p,A.bv,A.c3])
r(J.aN,[J.cV,J.aF,J.aA])
s(J.cR,A.c7)
s(J.dR,J.p)
r(J.b1,[J.bn,J.bX])
r(A.E,[A.br,A.cc,A.cS,A.d3,A.cY,A.d7,A.bZ,A.cz,A.ap,A.ce,A.d2,A.c9,A.cE])
r(A.h,[A.v,A.b2,A.am,A.cg,A.av])
r(A.v,[A.N,A.bL,A.a3,A.aj,A.a2])
r(A.N,[A.ca,A.a4,A.da,A.cf])
s(A.bK,A.b2)
r(A.aG,[A.bx,A.by])
s(A.bd,A.bx)
s(A.be,A.by)
s(A.bB,A.bu)
s(A.cd,A.bB)
s(A.bH,A.cd)
r(A.a0,[A.cC,A.cP,A.cB,A.d1,A.fo,A.fq,A.dY,A.fv,A.fw,A.fg,A.e7,A.dC,A.dD,A.dG,A.dE,A.dF,A.dB,A.dA,A.dH,A.dI,A.dN,A.dO,A.ec,A.dw,A.dq,A.ds,A.dJ,A.dK,A.eO,A.eP,A.eQ,A.eS,A.eM,A.eN,A.ev,A.ez,A.ew,A.ex,A.eA,A.ey,A.ed,A.ee,A.ef,A.en,A.eo,A.ep,A.eq,A.er,A.es,A.et,A.eu,A.eg,A.eh,A.ei,A.ej,A.ek,A.el,A.eB,A.em,A.eC,A.fB,A.fi,A.fk,A.f3,A.f1,A.f2,A.eT,A.eU,A.eV,A.eW,A.eX,A.eY,A.eZ,A.f_,A.f0,A.fI,A.fD,A.fE,A.fF,A.fs,A.ft])
r(A.cC,[A.dy,A.dS,A.fp,A.dX,A.e_,A.eI,A.ff,A.e8,A.fe,A.dx,A.fy,A.fz,A.fx,A.fA,A.fh,A.fj,A.fG,A.fC,A.fH])
s(A.aY,A.bG)
r(A.aR,[A.bI,A.cm])
s(A.bJ,A.bI)
s(A.bm,A.cP)
r(A.cB,[A.e1,A.dr,A.dt,A.du,A.dv,A.eR])
s(A.c5,A.cc)
r(A.d1,[A.d0,A.bk])
r(A.F,[A.aB,A.d9])
s(A.au,A.c3)
r(A.au,[A.ch,A.cj])
s(A.ci,A.ch)
s(A.b3,A.ci)
s(A.ck,A.cj)
s(A.b4,A.ck)
s(A.c1,A.b3)
s(A.c2,A.b4)
s(A.bA,A.d7)
s(A.ba,A.cm)
s(A.cT,A.bZ)
s(A.dT,A.cD)
r(A.cF,[A.dV,A.dU])
s(A.eG,A.eH)
r(A.ap,[A.c6,A.bT])
r(A.eD,[A.aq,A.az,A.ar])
r(A.bz,[A.co,A.cn])
s(A.cI,A.cL)
s(A.b7,A.aa)
s(A.dd,A.d6)
t(A.ch,A.H)
t(A.ci,A.ai)
t(A.cj,A.H)
t(A.ck,A.ai)
t(A.bB,A.ct)})()
var v={G:typeof self!="undefined"?self:globalThis,typeUniverse:{eC:new Map(),tR:{},eT:{},tPV:{},sEA:[]},mangledGlobalNames:{e:"int",i:"double",a_:"num",l:"String",r:"bool",c4:"Null",f:"List",B:"Object",U:"Map",ab:"JSObject"},mangledNames:{},types:["f<o>(f<f<o>>)","r(i)","r(e)","l(l)","i(i,i)","@(@)","~(B?,B?)","aa(f<l>,e,f<o>(f<f<o>>){tolerance:i?})","~()","e()","e(e)","f<e>()","aQ<e>()","~(l,f<i>)","~(f<R>,R,f<R>?)","@(l)","e(e,R)","cl({cancelled:r,finite:r,iterationLimit:r})","i(e,e)","Q(aq)","r(e,e)","e(e,b8)","r()","r(aT)","r(b_)","l(e)","l(bf)","an(l)","~(@,@)","0^(0^,0^)<a_>","+(f<o>,o)(an,f<f<o>>,e)","o(f<o>,f<o>,f<o>)","r(l)","f<i>(an)","w<l,f<i>>(l,@)","bS(h<l>{wish:r})","@(@,l)","b0(R,e,aq[e?])","e(w<l,i>,w<l,i>)","r(l,e)","bN(e)","e(w<e,i>,w<e,i>)","e(@,@)","ay(ay)","aa(aa)","~(e)"],interceptorsByTag:null,leafTags:null,arrayRti:Symbol("$ti"),rttc:{"2;":(a,b)=>c=>c instanceof A.bd&&a.b(c.a)&&b.b(c.b),"3;":(a,b,c)=>d=>d instanceof A.be&&a.b(d.a)&&b.b(d.b)&&c.b(d.c)}}
A.jA(v.typeUniverse,JSON.parse('{"aA":"aN","cV":"aN","aF":"aN","kX":"bv","bV":{"r":[],"a5":[]},"bW":{"a5":[]},"bY":{"ab":[]},"aN":{"ab":[]},"p":{"f":["1"],"v":["1"],"ab":[],"h":["1"],"as":["1"]},"cR":{"c7":[]},"dR":{"p":["1"],"f":["1"],"v":["1"],"ab":[],"h":["1"],"as":["1"]},"aX":{"M":["1"]},"b1":{"i":[],"a_":[],"ah":["a_"]},"bn":{"i":[],"e":[],"a_":[],"ah":["a_"],"a5":[]},"bX":{"i":[],"a_":[],"ah":["a_"],"a5":[]},"aM":{"l":[],"ah":["l"],"hF":[],"as":["@"],"a5":[]},"br":{"E":[]},"v":{"h":["1"]},"N":{"v":["1"],"h":["1"]},"ca":{"N":["1"],"v":["1"],"h":["1"],"N.E":"1","h.E":"1"},"ak":{"M":["1"]},"b2":{"h":["2"],"h.E":"2"},"bK":{"b2":["1","2"],"v":["2"],"h":["2"],"h.E":"2"},"c0":{"M":["2"]},"a4":{"N":["2"],"v":["2"],"h":["2"],"N.E":"2","h.E":"2"},"am":{"h":["1"],"h.E":"1"},"b6":{"M":["1"]},"bL":{"v":["1"],"h":["1"],"h.E":"1"},"bM":{"M":["1"]},"bd":{"bx":[],"aG":[]},"be":{"by":[],"aG":[]},"bH":{"cd":["1","2"],"bB":["1","2"],"bu":["1","2"],"ct":["1","2"],"U":["1","2"]},"bG":{"U":["1","2"]},"aY":{"bG":["1","2"],"U":["1","2"]},"cg":{"h":["1"],"h.E":"1"},"b9":{"M":["1"]},"bI":{"aR":["1"],"aQ":["1"],"v":["1"],"h":["1"]},"bJ":{"bI":["1"],"aR":["1"],"aQ":["1"],"v":["1"],"h":["1"]},"cP":{"a0":[],"ax":[]},"bm":{"a0":[],"ax":[]},"c5":{"E":[]},"cS":{"E":[]},"d3":{"E":[]},"a0":{"ax":[]},"cB":{"a0":[],"ax":[]},"cC":{"a0":[],"ax":[]},"d1":{"a0":[],"ax":[]},"d0":{"a0":[],"ax":[]},"bk":{"a0":[],"ax":[]},"cY":{"E":[]},"aB":{"F":["1","2"],"hB":["1","2"],"U":["1","2"],"F.K":"1","F.V":"2"},"a3":{"v":["1"],"h":["1"],"h.E":"1"},"at":{"M":["1"]},"aj":{"v":["1"],"h":["1"],"h.E":"1"},"S":{"M":["1"]},"a2":{"v":["w<1,2>"],"h":["w<1,2>"],"h.E":"w<1,2>"},"c_":{"M":["w<1,2>"]},"bx":{"aG":[]},"by":{"aG":[]},"bv":{"ab":[],"a5":[]},"c3":{"ab":[]},"au":{"bp":["1"],"ab":[],"as":["1"]},"b3":{"H":["i"],"au":["i"],"f":["i"],"bp":["i"],"v":["i"],"ab":[],"as":["i"],"h":["i"],"ai":["i"]},"b4":{"H":["e"],"au":["e"],"f":["e"],"bp":["e"],"v":["e"],"ab":[],"as":["e"],"h":["e"],"ai":["e"]},"c1":{"b3":[],"R":[],"H":["i"],"au":["i"],"f":["i"],"bp":["i"],"v":["i"],"ab":[],"as":["i"],"h":["i"],"ai":["i"],"a5":[],"H.E":"i","ai.E":"i"},"c2":{"b4":[],"fR":[],"H":["e"],"au":["e"],"f":["e"],"bp":["e"],"v":["e"],"ab":[],"as":["e"],"h":["e"],"ai":["e"],"a5":[],"H.E":"e","ai.E":"e"},"d7":{"E":[]},"bA":{"E":[]},"bg":{"M":["1"]},"av":{"h":["1"],"h.E":"1"},"ba":{"aR":["1"],"aQ":["1"],"v":["1"],"h":["1"]},"bb":{"M":["1"]},"F":{"U":["1","2"]},"bu":{"U":["1","2"]},"cd":{"bB":["1","2"],"bu":["1","2"],"ct":["1","2"],"U":["1","2"]},"aR":{"aQ":["1"],"v":["1"],"h":["1"]},"cm":{"aR":["1"],"aQ":["1"],"v":["1"],"h":["1"]},"d9":{"F":["l","@"],"U":["l","@"],"F.K":"l","F.V":"@"},"da":{"N":["l"],"v":["l"],"h":["l"],"N.E":"l","h.E":"l"},"bZ":{"E":[]},"cT":{"E":[]},"i":{"a_":[],"ah":["a_"]},"aZ":{"ah":["aZ"]},"e":{"a_":[],"ah":["a_"]},"f":{"v":["1"],"h":["1"]},"a_":{"ah":["a_"]},"aQ":{"v":["1"],"h":["1"]},"l":{"ah":["l"],"hF":[]},"cz":{"E":[]},"cc":{"E":[]},"ap":{"E":[]},"c6":{"E":[]},"bT":{"E":[]},"ce":{"E":[]},"d2":{"E":[]},"c9":{"E":[]},"cE":{"E":[]},"cU":{"E":[]},"c8":{"E":[]},"cf":{"N":["1"],"v":["1"],"h":["1"],"N.E":"1","h.E":"1"},"bw":{"jg":[]},"cG":{"bl":[]},"cZ":{"bl":[]},"cy":{"bl":[]},"d_":{"bl":[]},"co":{"bz":[]},"cn":{"bz":[]},"cI":{"cL":[]},"b7":{"aa":[]},"fR":{"f":["e"],"v":["e"],"h":["e"]},"R":{"f":["i"],"v":["i"],"h":["i"]}}'))
A.jz(v.typeUniverse,JSON.parse('{"v":1,"au":1,"cm":1,"cD":2,"cF":2}'))
var u=(function rtii(){var t=A.aJ
return{G:t("ah<@>"),d:t("aZ"),gw:t("v<@>"),bU:t("E"),q:t("R"),Z:t("ax"),M:t("b_"),Y:t("ay"),y:t("aa"),r:t("h<bO>"),O:t("h<l>"),l:t("h<i>"),hf:t("h<@>"),hb:t("h<e>"),W:t("p<o>"),w:t("p<R>"),gA:t("p<b_>"),bE:t("p<ay>"),u:t("p<bO>"),fD:t("p<bQ>"),eE:t("p<aa>"),h:t("p<f<o>>"),gm:t("p<f<R>>"),gy:t("p<f<i>>"),A:t("p<f<e>>"),df:t("p<w<l,i>>"),dx:t("p<w<e,i>>"),_:t("p<U<l,@>>"),eR:t("p<U<e,e>>"),gn:t("p<+(e,R)>"),s:t("p<l>"),ai:t("p<b8>"),e2:t("p<aT>"),eq:t("p<bf>"),d3:t("p<cu>"),n:t("p<i>"),b:t("p<@>"),t:t("p<e>"),e:t("as<@>"),T:t("bW"),m:t("ab"),R:t("aA"),aU:t("bp<@>"),gN:t("f<o>"),v:t("f<o>(f<f<o>>)"),E:t("f<R>"),V:t("f<f<o>>"),k:t("f<l>"),Q:t("f<aT>"),aL:t("f<cu>"),H:t("f<i>"),j:t("f<@>"),L:t("f<e>"),U:t("w<l,i>"),B:t("w<e,i>"),d8:t("w<l,f<i>>"),P:t("U<l,@>"),eO:t("U<@,@>"),bS:t("U<e,e>"),dm:t("U<l,f<i>>"),d4:t("b3"),eB:t("b4"),a:t("c4"),K:t("B"),gT:t("kY"),bQ:t("+()"),f:t("aQ<e>"),N:t("l"),ci:t("a5"),ak:t("aF"),cc:t("am<l>"),dD:t("am<e>"),J:t("b8"),C:t("an"),ez:t("aT"),e8:t("bf"),p:t("av<e>"),x:t("r"),bB:t("r(l)"),fT:t("r(e)"),i:t("i"),z:t("@"),S:t("e"),eH:t("hu<c4>?"),an:t("ab?"),D:t("f<R>?"),fG:t("f<i>?"),bM:t("f<@>?"),c:t("U<l,@>?"),X:t("B?"),dk:t("l?"),g:t("db?"),fQ:t("r?"),F:t("r()?"),I:t("i?"),h6:t("e?"),cg:t("a_?"),o:t("a_"),cA:t("~(l,@)")}})();(function constants(){var t=hunkHelpers.makeConstList
B.a5=J.cQ.prototype
B.a=J.p.prototype
B.w=J.bV.prototype
B.f=J.bn.prototype
B.n=J.b1.prototype
B.i=J.aM.prototype
B.a6=J.aA.prototype
B.a7=J.bY.prototype
B.d=A.c1.prototype
B.E=A.c2.prototype
B.G=J.cV.prototype
B.z=J.aF.prototype
B.I=new A.bm(A.kK(),A.aJ("bm<i>"))
B.U=new A.d_()
B.J=new A.cy()
B.K=new A.cG()
B.L=new A.bM(A.aJ("bM<0&>"))
B.B=function getTagFallback(o) {
  var s = Object.prototype.toString.call(o);
  return s.substring(8, s.length - 1);
}
B.M=function() {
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
B.R=function(getTagFallback) {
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
B.N=function(hooks) {
  if (typeof dartExperimentalFixupGetTag != "function") return hooks;
  hooks.getTag = dartExperimentalFixupGetTag(hooks.getTag);
}
B.Q=function(hooks) {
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
B.P=function(hooks) {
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
B.O=function(hooks) {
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
B.A=function(hooks) { return hooks; }

B.j=new A.dT()
B.S=new A.cU()
B.p=new A.e5()
B.T=new A.cZ()
B.b=new A.de()
B.q=new A.df()
B.r=new A.dh()
B.t=new A.cK("")
B.e=new A.aq(0,"converged")
B.l=new A.aq(1,"iterationLimit")
B.m=new A.aq(2,"cancelled")
B.c=new A.aq(3,"numericalFailure")
B.V=new A.cN(64,16,30,1000,1e-8,1e-7,1e-10,1/0)
B.W=new A.ar(0,"targetReached")
B.C=new A.ar(1,"stationary")
B.X=new A.ar(2,"noProgress")
B.Y=new A.ar(3,"iterationLimit")
B.Z=new A.ar(4,"cancelled")
B.a_=new A.ar(5,"deadlineExceeded")
B.a0=new A.ar(6,"numericalFailure")
B.a1=new A.ar(7,"staleRevision")
B.a2=new A.bR(100,1000,0.001,1e-8,1e-14,1e-14,1e-10,96,262144)
B.k=new A.az(0,"satisfied")
B.u=new A.az(1,"iterationLimit")
B.a3=new A.az(2,"cancelled")
B.a4=new A.az(3,"deadlineExceeded")
B.o=new A.az(4,"stalled")
B.h=new A.az(5,"numericalFailure")
B.D=new A.az(6,"staleRevision")
B.a8=new A.dU(null)
B.a9=new A.dV(null)
B.ak=t([],u.u)
B.v=t([],u.s)
B.x=t([],u.t)
B.y=t(["x","y","z"],u.s)
B.F={}
B.aa=new A.aY(B.F,[],A.aJ("aY<l,@>"))
B.ab=new A.be(0,0,0)
B.H=new A.bJ(B.F,0,A.aJ("bJ<e>"))
B.ac=A.fJ("kU")
B.ad=A.fJ("R")
B.ae=A.fJ("fR")
B.af=A.fJ("B")
B.ag=new A.b5(0,0,0)
B.ah=new A.b5(0,0,1)
B.ai=new A.b5(0,1,0)
B.aj=new A.b5(1,0,0)})();(function staticFields(){$.eF=null
$.ac=A.b([],A.aJ("p<B>"))
$.hG=null
$.e2=0
$.e3=A.k9()
$.hn=null
$.hm=null
$.ip=null
$.ij=null
$.iu=null
$.fm=null
$.fr=null
$.ha=null
$.eL=A.b([],A.aJ("p<f<B>?>"))
$.dj=A.A(u.N,A.aJ("cO"))})();(function lazyInitializers(){var t=hunkHelpers.lazyFinal
t($,"kW","iw",()=>A.io("_$dart_dartClosure"))
t($,"kV","hd",()=>A.io("_$dart_dartClosure_dartJSInterop"))
t($,"lc","iH",()=>A.b([new J.cR()],A.aJ("p<c7>")))
t($,"l0","ix",()=>A.aE(A.eb({
toString:function(){return"$receiver$"}})))
t($,"l1","iy",()=>A.aE(A.eb({$method$:null,
toString:function(){return"$receiver$"}})))
t($,"l2","iz",()=>A.aE(A.eb(null)))
t($,"l3","iA",()=>A.aE(function(){var $argumentsExpr$="$arguments$"
try{null.$method$($argumentsExpr$)}catch(s){return s.message}}()))
t($,"l6","iD",()=>A.aE(A.eb(void 0)))
t($,"l7","iE",()=>A.aE(function(){var $argumentsExpr$="$arguments$"
try{(void 0).$method$($argumentsExpr$)}catch(s){return s.message}}()))
t($,"l5","iC",()=>A.aE(A.hK(null)))
t($,"l4","iB",()=>A.aE(function(){try{null.$method$}catch(s){return s.message}}()))
t($,"l9","iG",()=>A.aE(A.hK(void 0)))
t($,"l8","iF",()=>A.aE(function(){try{(void 0).$method$}catch(s){return s.message}}()))
t($,"lb","fK",()=>A.is(B.af))
t($,"l_","hf",()=>{A.jc()
return $.e2})
t($,"la","ad",()=>A.ja(0))
t($,"kZ","he",()=>new A.cJ(new WeakMap(),"geometry sparse LDLT symbolic pattern",A.aJ("cJ<bz>")))})();(function nativeSupport(){!function(){var t=function(a){var n={}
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
A.au.$nativeSuperclassTag="ArrayBufferView"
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
var t=A.kI
if(typeof dartMainRunner==="function"){dartMainRunner(t,[])}else{t([])}})})()