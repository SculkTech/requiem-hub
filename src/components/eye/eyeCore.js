/* eslint-disable */
// @ts-nocheck
// The Requiem of Gears v0.6 "arcane gear core" menu background, translated
// method-for-method from Geared Core 1.3.14 (EyeBackground) with a bytecode
// translator. Pixel colours, timings and layout match the modpack, so the maths
// below mirrors the Java one-to-one (ints use |0, longs use BigInt).

const S = {};
const MASK48 = (1n << 48n) - 1n;
function d2i(x) {
  if (x !== x) return 0;
  if (x >= 2147483647) return 2147483647;
  if (x <= -2147483648) return -2147483648;
  return Math.trunc(x) | 0;
}
function d2l(x) {
  if (x !== x) return 0n;
  if (x >= 9.223372036854776e18) return 9223372036854775807n;
  if (x <= -9.223372036854776e18) return -9223372036854775808n;
  return BigInt(Math.trunc(x));
}
const lcmp = (a, b) => (a > b ? 1 : a < b ? -1 : 0);
const cmpg = (a, b) => (a > b ? 1 : a < b ? -1 : a === b ? 0 : 1);
const cmpl = (a, b) => (a > b ? 1 : a < b ? -1 : a === b ? 0 : -1);
function id(s) {
  return s;
}
function nextBits(o, bits) {
  o.seed = (o.seed * 0x5deece66dn + 0xbn) & MASK48;
  return Number(BigInt.asIntN(32, o.seed >> BigInt(48 - bits)));
}
const J = {
  Math_sin_D: Math.sin,
  Math_cos_D: Math.cos,
  Math_floor_D: Math.floor,
  Math_ceil_D: Math.ceil,
  Math_sqrt_D: Math.sqrt,
  Math_exp_D: Math.exp,
  Math_pow_DD: Math.pow,
  Math_atan2_DD: Math.atan2,
  Math_abs_D: Math.abs,
  Math_abs_I: (a) => (a < 0 ? -a | 0 : a),
  Math_max_DD: (a, b) => (a !== a || b !== b ? NaN : Math.max(a, b)),
  Math_min_DD: (a, b) => (a !== a || b !== b ? NaN : Math.min(a, b)),
  Math_max_II: (a, b) => (a > b ? a : b),
  Math_min_II: (a, b) => (a < b ? a : b),
  Math_floorMod_II: (a, b) => ((a % b) + b) % b,
  Math_floorMod_JI: (a, b) => {
    const B = BigInt(b);
    return Number(((a % B) + B) % B);
  },
  Math_round_D: (x) => (x !== x ? 0n : d2l(Math.floor(x + 0.5))),
  Math_toRadians_D: (d) => (d / 180) * Math.PI,
  Arrays_copyOf_AI: (a, n) => {
    const r = new a.constructor(n);
    r.set(a.subarray(0, Math.min(n, a.length)));
    return r;
  },
  // NativeImage stores ABGR ints (red in the low byte), like Minecraft's.
  NativeImage_init: (o, w, h) => {
    o.w = w;
    o.h = h;
    o.px = new Int32Array(w * h);
  },
  NativeImage_getWidth: (o) => o.w,
  NativeImage_getHeight: (o) => o.h,
  NativeImage_getPixelRGBA: (o, x, y) => o.px[y * o.w + x],
  NativeImage_setPixelRGBA: (o, x, y, c) => {
    o.px[y * o.w + x] = c;
  },
  Random_init: (o, seed) => {
    o.seed = (seed ^ 0x5deece66dn) & MASK48;
  },
  Random_nextDouble: (o) => (nextBits(o, 26) * 134217728 + nextBits(o, 27)) * 1.1102230246251565e-16,
};

// Generated from Geared Core's EyeBackground by scripts/jvm2js.py. Do not edit by hand.

function bakeStarsAndVeins() {
  let pc = 0;
  let l0, l1, l2, l4, l6, l7, t1, t2, t3, t4, t5, t6;
  let t7, t8, t9, t10, t11, t12, t13, t14, t15, t16, t17, t18;
  let t19, t20, t21, t22, t23, t24, t25, t26, t27, t28, t29, t30;
  let t31;
  L: for (;;) switch (pc) {
  case 0:
    l0 = 0;
  case 2:
    t1 = l0 >= (90);
    if (t1) { pc = 92; continue L; }
    t2 = S.stars;
    t3 = Math.imul(l0, 4);
    t4 = rand(l0, (31));
    t2[t3] = Math.fround((t4 * (480.0)));
    t5 = S.stars;
    t6 = ((Math.imul(l0, 4) + 1) | 0);
    t7 = rand(l0, (32));
    t5[t6] = Math.fround((t7 * (270.0)));
    t8 = S.stars;
    t9 = ((Math.imul(l0, 4) + 2) | 0);
    t10 = rand(l0, (33));
    t8[t9] = Math.fround(((t10 * (3.141592653589793)) * (2.0)));
    t11 = S.stars;
    t12 = ((Math.imul(l0, 4) + 3) | 0);
    t13 = rand(l0, (34));
    t11[t12] = Math.fround(t13);
    l0 = (l0 + 1) | 0;
    pc = 2; continue L;
  case 92:
    t14 = { __new: 'Random' };
    J.Random_init(t14, (11n));
    l0 = t14;
    l1 = 0;
  case 105:
    t15 = l1 >= S.veins.length;
    if (t15) { pc = 260; continue L; }
    t16 = (((l1 / S.veins.length) * (3.141592653589793)) * (2.0));
    t17 = J.Random_nextDouble(l0);
    l2 = (t16 + ((t17 * (0.3)) - (0.15)));
    l4 = (88.0);
    t18 = new Float64Array((96));
    l6 = t18;
    l7 = 0;
  case 157:
    t19 = cmpl(l4, (34.0)) <= 0;
    if (t19) { pc = 240; continue L; }
    t20 = l7 >= (48);
    if (t20) { pc = 240; continue L; }
    t21 = l6;
    t22 = Math.imul(l7, 2);
    t23 = J.Math_cos_D(l2);
    t21[t22] = ((240.0) + (t23 * l4));
    t24 = l6;
    t25 = ((Math.imul(l7, 2) + 1) | 0);
    t26 = J.Math_sin_D(l2);
    t24[t25] = ((113.0) + (t26 * l4));
    l7 = (l7 + 1) | 0;
    l4 = (l4 - (1.2));
    t27 = l2;
    t28 = J.Random_nextDouble(l0);
    l2 = (t27 + ((t28 * (0.07)) - (0.035)));
    pc = 157; continue L;
  case 240:
    t29 = S.veins;
    t30 = l1;
    t31 = J.Arrays_copyOf_AI(l6, Math.imul(l7, 2));
    t29[t30] = t31;
    l1 = (l1 + 1) | 0;
    pc = 105; continue L;
  case 260:
    return;
  }
}

function clinit() {
  let pc = 0;
  let t1, t2, t3, t4, t5, t6, t7, t8, t9, t10, t11, t12;
  let t13, t14, t15, t16, t17, t18, t19, t20, t21, t22, t23, t24;
  let t25;
  L: for (;;) switch (pc) {
  case 0:
    t1 = id(('dynamic/eye_base'));
    S.BASE = t1;
    t2 = id(('dynamic/eye_nebula'));
    S.NEBULA = t2;
    t3 = id(('dynamic/eye_vignette'));
    S.VIGNETTE = t3;
    t4 = id(('dynamic/eye_glow'));
    S.GLOW = t4;
    t5 = id(('dynamic/eye_overlay'));
    S.OVERLAY = t5;
    t6 = grade((2758722));
    S.V0 = t6;
    t7 = grade((4663914));
    S.V1 = t7;
    t8 = grade((6963112));
    S.V2 = t8;
    t9 = grade((10844896));
    S.V3 = t9;
    t10 = grade((6963490));
    S.B1 = t10;
    t11 = grade((10381868));
    S.B2 = t11;
    t12 = grade((13672516));
    S.B3 = t12;
    t13 = grade((15914620));
    S.B4 = t13;
    t14 = grade((15918840));
    S.PALE = t14;
    t15 = grade((2760768));
    S.GEAR_FAR = t15;
    t16 = grade((3812693));
    S.GEAR_FAR_EDGE = t16;
    t17 = grade((1314588));
    S.DARK = t17;
    t18 = new Int32Array(4);
    t18[0] = S.B1;
    t18[1] = S.B2;
    t18[2] = S.B3;
    t18[3] = S.B4;
    S.BRASS = t18;
    t19 = new Int32Array((8));
    t19[0] = (495);
    t19[1] = (186);
    t19[2] = (341);
    t19[3] = (414);
    t19[4] = (243);
    t19[5] = (471);
    t19[(6)] = (313);
    t19[(7)] = (124);
    S.RUNES = t19;
    t20 = new Int32Array((129600));
    S.buf = t20;
    t21 = new Uint8Array((129600));
    S.marked = t21;
    t22 = new Int32Array((8192));
    S.dirty = t22;
    S.drawnFrame = (-9223372036854775808n);
    t23 = new Float32Array((448));
    S.glows = t23;
    t24 = new Float32Array((360));
    S.stars = t24;
    t25 = new Array((14)).fill(null);
    S.veins = t25;
    return;
  }
}

function add(l0, l2, l4, l5) {
  let pc = 0;
  L: for (;;) switch (pc) {
  case 0:
    plot(l0, l2, l4, l5);
    return;
  }
}

function glow(l0, l2, l4, l6, l7) {
  let pc = 0; let l9, t1, t2, t3, t4;
  L: for (;;) switch (pc) {
  case 0:
    t1 = cmpg(l7, (0.01)) > 0;
    if (t1) { pc = 10; continue L; }
    return;
  case 10:
    t2 = Math.imul(((S.glowCount + 1) | 0), (7)) <= S.glows.length;
    if (t2) { pc = 40; continue L; }
    t3 = J.Arrays_copyOf_AI(S.glows, Math.imul(S.glows.length, 2));
    S.glows = t3;
  case 40:
    t4 = S.glowCount;
    S.glowCount = ((t4 + 1) | 0);
    l9 = Math.imul(t4, (7));
    S.glows[l9] = Math.fround(l0);
    S.glows[((l9 + 1) | 0)] = Math.fround(l2);
    S.glows[((l9 + 2) | 0)] = Math.fround(l4);
    S.glows[((l9 + 3) | 0)] = Math.fround(Math.fround(((l6 >> (16)) & (255))) / (Math.fround(255.0)));
    S.glows[((l9 + 4) | 0)] = Math.fround(Math.fround(((l6 >> (8)) & (255))) / (Math.fround(255.0)));
    S.glows[((l9 + 5) | 0)] = Math.fround(Math.fround((l6 & (255))) / (Math.fround(255.0)));
    S.glows[((l9 + (6)) | 0)] = Math.fround(l7);
    return;
  }
}

function smooth(l0) {
  let pc = 0;
  L: for (;;) switch (pc) {
  case 0:
    return ((l0 * l0) * ((3.0) - ((2.0) * l0)));
  }
}

function dashedLine(l0, l2, l4, l6, l8, l9, l11) {
  let pc = 0;
  let l13, l14, l15, l16, l17, l18, l19, l20, l21, l22, l23, l24;
  let l25, l27, l29, t1, t2, t3, t4, t5, t6, t7, t8, t9;
  let t10, t11, t12, t13, t14, t15, t16, t17, t18, t19, t20, k0;
  L: for (;;) switch (pc) {
  case 0:
    t1 = J.Math_floor_D(l0);
    l13 = d2i(t1);
    t2 = J.Math_floor_D(l2);
    l14 = d2i(t2);
    t3 = J.Math_floor_D(l4);
    l15 = d2i(t3);
    t4 = J.Math_floor_D(l6);
    l16 = d2i(t4);
    t5 = J.Math_abs_I(((l15 - l13) | 0));
    l17 = t5;
    t6 = J.Math_abs_I(((l16 - l14) | 0));
    l18 = ((-t6) | 0);
    t7 = l13 >= l15;
    if (t7) { pc = 62; continue L; }
    k0 = 1;
    pc = 63; continue L;
  case 62:
    k0 = -1;
  case 63:
    l19 = k0;
    t8 = l14 >= l16;
    if (t8) { pc = 76; continue L; }
    k0 = 1;
    pc = 77; continue L;
  case 76:
    k0 = -1;
  case 77:
    l20 = k0;
    l21 = ((l17 + l18) | 0);
    l22 = 0;
    t9 = J.Math_max_II(l17, ((-l18) | 0));
    t10 = J.Math_max_II(1, t9);
    l23 = t10;
  case 103:
    t11 = J.Math_floorMod_II(((l22 - l8) | 0), (6));
    t12 = t11 >= 4;
    if (t12) { pc = 123; continue L; }
    k0 = S.V1;
    pc = 126; continue L;
  case 123:
    k0 = S.V0;
  case 126:
    l24 = k0;
    l25 = (l22 / l23);
    t13 = J.Math_max_DD(((((l9 - (0.7)) / (0.3)) * (1 - l25)) * (0.7)), ((((l11 - (0.7)) / (0.3)) * l25) * (0.7)));
    t14 = J.Math_max_DD(0, t13);
    l27 = t14;
    t15 = cmpl(l27, 0) <= 0;
    if (t15) { pc = 201; continue L; }
    t16 = mix(l24, S.V3, l27);
    l24 = t16;
  case 201:
    plot(l13, l14, l24, 1);
    t17 = l13 !== l15;
    if (t17) { pc = 230; continue L; }
    t18 = l14 !== l16;
    if (t18) { pc = 230; continue L; }
    pc = 284; continue L;
  case 230:
    l29 = Math.imul(2, l21);
    t19 = l29 < l18;
    if (t19) { pc = 257; continue L; }
    l21 = ((l21 + l18) | 0);
    l13 = ((l13 + l19) | 0);
  case 257:
    t20 = l29 > l17;
    if (t20) { pc = 278; continue L; }
    l21 = ((l21 + l17) | 0);
    l14 = ((l14 + l20) | 0);
  case 278:
    l22 = (l22 + 1) | 0;
    pc = 103; continue L;
  case 284:
    return;
  }
}

function valueNoise(l0, l1, l2, l3) {
  let pc = 0; let l10, l11, l13, l15, l17, l19, l21, l4, l5, l7, l9, t1, t2, t3, t4, t5, t6, t7, t8, t9, t10, t11, t12;
  L: for (;;) switch (pc) {
  case 0:
    l4 = (((480) / l2) | 0);
    l5 = (l0 / l2);
    l7 = (l1 / l2);
    t1 = J.Math_floor_D(l5);
    l9 = d2i(t1);
    t2 = J.Math_floor_D(l7);
    l10 = d2i(t2);
    t3 = smooth((l5 - l9));
    l11 = t3;
    t4 = smooth((l7 - l10));
    l13 = t4;
    t5 = J.Math_floorMod_II(l9, l4);
    t6 = hash(t5, l10, l3);
    l15 = t6;
    t7 = J.Math_floorMod_II(((l9 + 1) | 0), l4);
    t8 = hash(t7, l10, l3);
    l17 = t8;
    t9 = J.Math_floorMod_II(l9, l4);
    t10 = hash(t9, ((l10 + 1) | 0), l3);
    l19 = t10;
    t11 = J.Math_floorMod_II(((l9 + 1) | 0), l4);
    t12 = hash(t11, ((l10 + 1) | 0), l3);
    l21 = t12;
    return (((l15 + ((l17 - l15) * l11)) * (1 - l13)) + ((l19 + ((l21 - l19) * l11)) * l13));
  }
}

function rand(l0, l1) {
  let pc = 0; let l2;
  L: for (;;) switch (pc) {
  case 0:
    l2 = BigInt.asIntN(64, BigInt.asIntN(64, BigInt(l0) * (-7046029254386353131n)) + BigInt.asIntN(64, BigInt(l1) * (-4417276706812531889n)));
    l2 = (l2 ^ BigInt.asIntN(64, BigInt.asUintN(64, l2) >> BigInt((31) & 63)));
    l2 = BigInt.asIntN(64, l2 * (-4658895280553007687n));
    l2 = (l2 ^ BigInt.asIntN(64, BigInt.asUintN(64, l2) >> BigInt((29) & 63)));
    return (Number(BigInt.asIntN(64, BigInt.asUintN(64, l2) >> BigInt((11) & 63))) * (1.1102230246251565E-16));
  }
}

function mod(l0, l2) {
  let pc = 0; let l4, t1, k0;
  L: for (;;) switch (pc) {
  case 0:
    l4 = (l0 % l2);
    t1 = cmpg(l4, 0) >= 0;
    if (t1) { pc = 19; continue L; }
    k0 = (l4 + l2);
    pc = 21; continue L;
  case 19:
    k0 = l4;
  case 21:
    return k0;
  }
}

function gradeImage(l0) {
  let pc = 0; let l1, l2, l3, l4, l5, t1, t2, t3, t4, t5, t6, t7, t8;
  L: for (;;) switch (pc) {
  case 0:
    l1 = 0;
  case 2:
    t1 = l1;
    t2 = J.NativeImage_getHeight(l0);
    t3 = t1 >= t2;
    if (t3) { pc = 109; continue L; }
    l2 = 0;
  case 12:
    t4 = l2;
    t5 = J.NativeImage_getWidth(l0);
    t6 = t4 >= t5;
    if (t6) { pc = 103; continue L; }
    t7 = J.NativeImage_getPixelRGBA(l0, l2, l1);
    l3 = t7;
    l4 = ((((l3 & (255)) << (16)) | (l3 & (65280))) | ((l3 >> (16)) & (255)));
    t8 = grade(l4);
    l5 = t8;
    J.NativeImage_setPixelRGBA(l0, l2, l1, ((((l3 & (-16777216)) | ((l5 & (255)) << (16))) | (l5 & (65280))) | ((l5 >> (16)) & (255))));
    l2 = (l2 + 1) | 0;
    pc = 12; continue L;
  case 103:
    l1 = (l1 + 1) | 0;
    pc = 2; continue L;
  case 109:
    return;
  }
}

function toAbgr(l0) {
  let pc = 0;
  L: for (;;) switch (pc) {
  case 0:
    return (((l0 & (-16711936)) | ((l0 >> (16)) & (255))) | ((l0 & (255)) << (16)));
  }
}

function bigGear(l0, l2, l4, l6, l8, l9, l10, l11, l12) {
  let pc = 0;
  let l14, l15, l16, l17, l18, l19, l20, l22, l24, l26, l28, l29;
  let l30, l31, l32, t1, t2, t3, t4, t5, t6, t7, t8, t9;
  let t10, t11, t12, t13, t14, t15, t16, t17, t18, t19, t20, t21;
  let t22, t23, t24, t25, t26, t27, t28, t29, t30, t31, k0;
  L: for (;;) switch (pc) {
  case 0:
    l14 = d2i(((l0 - l4) - (4.0)));
    l15 = d2i(((l0 + l4) + (5.0)));
    l16 = d2i(((l2 - l4) - (4.0)));
    l17 = d2i(((l2 + l4) + (5.0)));
    t1 = J.Math_max_II(0, l16);
    l18 = t1;
  case 52:
    t2 = l18;
    t3 = J.Math_min_II((270), l17);
    t4 = t2 >= t3;
    if (t4) { pc = 428; continue L; }
    t5 = J.Math_max_II(0, l14);
    l19 = t5;
  case 73:
    t6 = l19;
    t7 = J.Math_min_II((480), l15);
    t8 = t6 >= t7;
    if (t8) { pc = 422; continue L; }
    l20 = ((l19 + (0.5)) - l0);
    l22 = ((l18 + (0.5)) - l2);
    t9 = J.Math_sqrt_D(((l20 * l20) + (l22 * l22)));
    l24 = t9;
    t10 = cmpl(l24, (l4 + (3.5))) <= 0;
    if (t10) { pc = 139; continue L; }
    pc = 416; continue L;
  case 139:
    t11 = J.Math_atan2_DD(l22, l20);
    l26 = (t11 - l6);
    t12 = mod(((l26 * l8) / (6.283185307179586)), 1);
    t13 = cmpg(t12, (0.45)) >= 0;
    if (t13) { pc = 176; continue L; }
    k0 = 1;
    pc = 177; continue L;
  case 176:
    k0 = 0;
  case 177:
    l28 = k0;
    t14 = cmpg(l24, (l4 * (0.28))) > 0;
    if (t14) { pc = 198; continue L; }
    l29 = l9;
    pc = 341; continue L;
  case 198:
    t15 = cmpg(l24, (l4 * (0.72))) > 0;
    if (t15) { pc = 305; continue L; }
    l30 = 0;
    l31 = 0;
  case 216:
    t16 = l31 >= l11;
    if (t16) { pc = 290; continue L; }
    t17 = l30 !== 0;
    if (t17) { pc = 290; continue L; }
    t18 = mod(((l26 - (((l31 * (3.141592653589793)) * (2.0)) / l11)) + (3.141592653589793)), (6.283185307179586));
    t19 = J.Math_abs_D((t18 - (3.141592653589793)));
    l32 = t19;
    t20 = cmpg((l32 * l24), (1.6)) >= 0;
    if (t20) { pc = 281; continue L; }
    k0 = 1;
    pc = 282; continue L;
  case 281:
    k0 = 0;
  case 282:
    l30 = k0;
    l31 = (l31 + 1) | 0;
    pc = 216; continue L;
  case 290:
    t21 = l30 !== 0;
    if (t21) { pc = 298; continue L; }
    pc = 416; continue L;
  case 298:
    l29 = l9;
    pc = 341; continue L;
  case 305:
    t22 = cmpg(l24, l4) > 0;
    if (t22) { pc = 320; continue L; }
    l29 = l9;
    pc = 341; continue L;
  case 320:
    t23 = l28 === 0;
    if (t23) { pc = 416; continue L; }
    t24 = cmpg(l24, (l4 + (3.0))) > 0;
    if (t24) { pc = 416; continue L; }
    l29 = l9;
  case 341:
    t25 = J.Math_abs_D((l24 - l4));
    t26 = cmpg(t25, (0.8)) < 0;
    if (t26) { pc = 399; continue L; }
    t27 = J.Math_abs_D((l24 - (l4 * (0.72))));
    t28 = cmpg(t27, (0.8)) < 0;
    if (t28) { pc = 399; continue L; }
    t29 = l28 === 0;
    if (t29) { pc = 403; continue L; }
    t30 = J.Math_abs_D(((l24 - l4) - (3.0)));
    t31 = cmpg(t30, (0.8)) >= 0;
    if (t31) { pc = 403; continue L; }
  case 399:
    l29 = l10;
  case 403:
    plot(l19, l18, l29, l12);
  case 416:
    l19 = (l19 + 1) | 0;
    pc = 73; continue L;
  case 422:
    l18 = (l18 + 1) | 0;
    pc = 52; continue L;
  case 428:
    return;
  }
}

function mix(l0, l1, l2) {
  let pc = 0; let l4, l5, l6, t1, t2;
  L: for (;;) switch (pc) {
  case 0:
    t1 = J.Math_min_DD(1, l2);
    t2 = J.Math_max_DD(0, t1);
    l2 = t2;
    l4 = d2i(((((l0 >> (16)) & (255)) * (1 - l2)) + (((l1 >> (16)) & (255)) * l2)));
    l5 = d2i(((((l0 >> (8)) & (255)) * (1 - l2)) + (((l1 >> (8)) & (255)) * l2)));
    l6 = d2i((((l0 & (255)) * (1 - l2)) + ((l1 & (255)) * l2)));
    return (((l4 << (16)) | (l5 << (8))) | l6);
  }
}

function smallGear(l0, l2, l4, l6, l8, l9, l10) {
  let pc = 0;
  let l11, l12, l13, l14, l16, l18, t1, t2, t3, t4, t5, t6;
  let t7, t8, t9, t10, t11, t12, t13, t14, t15, t16, t17, t18;
  let k0, k1, k2;
  L: for (;;) switch (pc) {
  case 0:
    t1 = J.Math_ceil_D(l4);
    l11 = ((d2i(t1) + 3) | 0);
    l12 = ((-l11) | 0);
  case 15:
    t2 = l12 > l11;
    if (t2) { pc = 292; continue L; }
    l13 = ((-l11) | 0);
  case 27:
    t3 = l13 > l11;
    if (t3) { pc = 286; continue L; }
    t4 = J.Math_sqrt_D(((Math.imul(l13, l13) + Math.imul(l12, l12)) | 0));
    l14 = t4;
    t5 = J.Math_atan2_DD(l12, l13);
    l16 = (t5 - l6);
    t6 = mod(((l16 * l10) / (6.283185307179586)), 1);
    t7 = cmpg(t6, (0.5)) >= 0;
    if (t7) { pc = 90; continue L; }
    k0 = 1;
    pc = 91; continue L;
  case 90:
    k0 = 0;
  case 91:
    l18 = k0;
    t8 = cmpg(l14, (l4 - (1.5))) > 0;
    if (t8) { pc = 159; continue L; }
    t9 = cmpl(l14, (1.2)) <= 0;
    if (t9) { pc = 159; continue L; }
    t10 = ((l13 + l12) | 0) < 0;
    k0 = (l0 + l13);
    k1 = (l2 + l12);
    if (t10) { pc = 144; continue L; }
    t11 = cmpl(l14, (l4 - (2.5))) <= 0;
    if (t11) { pc = 149; continue L; }
  case 144:
    k2 = l8;
    pc = 152; continue L;
  case 149:
    k2 = S.B1;
  case 152:
    plot(k0, k1, k2, 1);
    pc = 280; continue L;
  case 159:
    t12 = cmpg(l14, (1.2)) > 0;
    if (t12) { pc = 188; continue L; }
    plot((l0 + l13), (l2 + l12), S.DARK, 1);
    pc = 280; continue L;
  case 188:
    t13 = cmpg(l14, (l4 + (0.5))) <= 0;
    if (t13) { pc = 217; continue L; }
    t14 = l18 === 0;
    if (t14) { pc = 246; continue L; }
    t15 = cmpg(l14, (l4 + (2.0))) > 0;
    if (t15) { pc = 246; continue L; }
  case 217:
    t16 = l12 >= 0;
    k0 = (l0 + l13);
    k1 = (l2 + l12);
    if (t16) { pc = 237; continue L; }
    k2 = l9;
    pc = 239; continue L;
  case 237:
    k2 = l8;
  case 239:
    plot(k0, k1, k2, 1);
    pc = 280; continue L;
  case 246:
    t17 = l18 === 0;
    if (t17) { pc = 280; continue L; }
    t18 = cmpg(l14, (l4 + (3.0))) > 0;
    if (t18) { pc = 280; continue L; }
    plot((l0 + l13), (l2 + l12), S.DARK, 1);
  case 280:
    l13 = (l13 + 1) | 0;
    pc = 27; continue L;
  case 286:
    l12 = (l12 + 1) | 0;
    pc = 15; continue L;
  case 292:
    return;
  }
}

function bakeNebula() {
  let pc = 0;
  let l0, l1, l10, l11, l12, l13, l14, l16, l17, l18, l3, l5;
  let l6, l7, l8, l9, t1, t2, t3, t4, t5, t6, t7, t8;
  let t9, t10, t11, t12, t13, t14, t15, t16, t17, t18, t19, t20;
  L: for (;;) switch (pc) {
  case 0:
    t1 = new Float64Array((129600));
    l0 = t1;
    l1 = (1.7976931348623157E308);
    l3 = (-1.7976931348623157E308);
    t2 = new Array(4).fill(null);
    t3 = new Int32Array(2);
    t3[0] = (64);
    t3[1] = (100);
    t2[0] = t3;
    t4 = new Int32Array(2);
    t4[0] = (32);
    t4[1] = (50);
    t2[1] = t4;
    t5 = new Int32Array(2);
    t5[0] = (16);
    t5[1] = (25);
    t2[2] = t5;
    t6 = new Int32Array(2);
    t6[0] = (8);
    t6[1] = (12);
    t2[3] = t6;
    l5 = t2;
    l6 = 0;
  case 87:
    t7 = l6 >= (270);
    if (t7) { pc = 216; continue L; }
    l7 = 0;
  case 98:
    t8 = l7 >= (480);
    if (t8) { pc = 210; continue L; }
    l8 = 0;
    l10 = l5;
    l11 = l10.length;
    l12 = 0;
  case 121:
    t9 = l12 >= l11;
    if (t9) { pc = 177; continue L; }
    l13 = l10[l12];
    t10 = l8;
    t11 = valueNoise(l7, l6, l13[0], ((Math.imul(l13[0], (31)) + (7)) | 0));
    l8 = (t10 + ((t11 * l13[1]) / (100.0)));
    l12 = (l12 + 1) | 0;
    pc = 121; continue L;
  case 177:
    l0[((Math.imul(l6, (480)) + l7) | 0)] = l8;
    t12 = J.Math_min_DD(l1, l8);
    l1 = t12;
    t13 = J.Math_max_DD(l3, l8);
    l3 = t13;
    l7 = (l7 + 1) | 0;
    pc = 98; continue L;
  case 210:
    l6 = (l6 + 1) | 0;
    pc = 87; continue L;
  case 216:
    t14 = { __new: 'NativeImage' };
    J.NativeImage_init(t14, (480), (270), 0);
    l6 = t14;
    l7 = S.V2;
    l8 = S.B2;
    l9 = 0;
  case 245:
    t15 = l9 >= l0.length;
    if (t15) { pc = 431; continue L; }
    l10 = ((l0[l9] - l1) / (l3 - l1));
    t16 = J.Math_max_DD(0, (l10 - (0.45)));
    l12 = ((t16 * (1.6)) * (0.35));
    t17 = J.Math_max_DD(0, (l10 - (0.7)));
    l14 = (t17 * (0.5));
    t18 = clamp(((((l7 >> (16)) & (255)) * l12) + (((l8 >> (16)) & (255)) * l14)));
    l16 = t18;
    t19 = clamp(((((l7 >> (8)) & (255)) * l12) + (((l8 >> (8)) & (255)) * l14)));
    l17 = t19;
    t20 = clamp((((l7 & (255)) * l12) + ((l8 & (255)) * l14)));
    l18 = t20;
    J.NativeImage_setPixelRGBA(l6, ((l9 % (480)) | 0), ((l9 / (480)) | 0), ((((-16777216) | (l18 << (16))) | (l17 << (8))) | l16));
    l9 = (l9 + 1) | 0;
    pc = 245; continue L;
  case 431:
    return l6;
  }
}

function hash(l0, l1, l2) {
  let pc = 0; let l3;
  L: for (;;) switch (pc) {
  case 0:
    l3 = BigInt.asIntN(64, BigInt.asIntN(64, BigInt.asIntN(64, BigInt(l0) * (-7046029254386353131n)) + BigInt.asIntN(64, BigInt(l1) * (-4417276706812531889n))) + BigInt.asIntN(64, BigInt(l2) * (1609587929392839161n)));
    l3 = (l3 ^ BigInt.asIntN(64, BigInt.asUintN(64, l3) >> BigInt((31) & 63)));
    l3 = BigInt.asIntN(64, l3 * (-4658895280553007687n));
    l3 = (l3 ^ BigInt.asIntN(64, BigInt.asUintN(64, l3) >> BigInt((29) & 63)));
    return (Number(BigInt.asIntN(64, BigInt.asUintN(64, l3) >> BigInt((11) & 63))) * (1.1102230246251565E-16));
  }
}

function paint(l0) {
  let pc = 0;
  let l10, l11, l12, l13, l14, l15, l16, l17, l18, l19, l2, l20;
  let l21, l22, l23, l24, l25, l26, l27, l28, l29, l30, l31, l32;
  let l33, l34, l35, l36, l37, l38, l39, l4, l40, l41, l42, l43;
  let l44, l45, l46, l47, l48, l49, l50, l51, l52, l53, l54, l55;
  let l56, l57, l58, l59, l6, l60, l62, l7, l9, t1, t2, t3;
  let t4, t5, t6, t7, t8, t9, t10, t11, t12, t13, t14, t15;
  let t16, t17, t18, t19, t20, t21, t22, t23, t24, t25, t26, t27;
  let t28, t29, t30, t31, t32, t33, t34, t35, t36, t37, t38, t39;
  let t40, t41, t42, t43, t44, t45, t46, t47, t48, t49, t50, t51;
  let t52, t53, t54, t55, t56, t57, t58, t59, t60, t61, t62, t63;
  let t64, t65, t66, t67, t68, t69, t70, t71, t72, t73, t74, t75;
  let t76, t77, t78, t79, t80, t81, t82, t83, t84, t85, t86, t87;
  let t88, t89, t90, t91, t92, t93, t94, t95, t96, t97, t98, t99;
  let t100, t101, t102, t103, t104, t105, t106, t107, t108, t109, t110, t111;
  let t112, t113, t114, t115, t116, t117, t118, t119, t120, t121, t122, t123;
  let t124, t125, t126, t127, t128, t129, t130, t131, t132, t133, t134, t135;
  let t136, t137, t138, t139, t140, t141, t142, t143, t144, t145, t146, t147;
  let t148, t149, t150, t151, t152, t153, t154, t155, t156, t157, t158, t159;
  let t160, t161, t162, t163, t164, t165, t166, t167, t168, t169, t170, t171;
  let t172, t173, t174, t175, t176, t177, t178, t179, t180, t181, t182, t183;
  let t184, t185, t186, t187, t188, t189, t190, t191, t192, t193, t194, t195;
  let t196, t197, t198, t199, t200, t201, t202, t203, t204, t205, t206, t207;
  let t208, t209, t210, t211, t212, t213, t214, t215, t216, t217, t218, t219;
  let t220, t221, t222, t223, t224, t225, t226, t227, t228, t229, t230, t231;
  let t232, t233, t234, t235, t236, t237, t238, t239, t240, t241, k0, k1;
  let k2, k3, k4, k5;
  L: for (;;) switch (pc) {
  case 0:
    t1 = J.Math_cos_D(((((l0 % (4.0)) / (4.0)) * (3.141592653589793)) * (2.0)));
    l2 = ((t1 + 1) / (2.0));
    t2 = heartbeat(l0);
    l4 = (t2 * (0.6));
    l6 = 0;
  case 40:
    t3 = l6 >= (90);
    if (t3) { pc = 294; continue L; }
    l7 = S.stars[Math.imul(l6, 4)];
    l9 = S.stars[((Math.imul(l6, 4) + 1) | 0)];
    l11 = ((l7 - (240.0)) / (170.0));
    l13 = ((l9 - (113.0)) / (100.0));
    t4 = cmpg(((l11 * l11) + (l13 * l13)), 1) >= 0;
    if (t4) { pc = 114; continue L; }
    pc = 288; continue L;
  case 114:
    t5 = J.Math_sin_D(((l0 * (2.2)) + S.stars[((Math.imul(l6, 4) + 2) | 0)]));
    l15 = ((t5 + 1) / (2.0));
    add(l7, l9, S.PALE, ((0.25) + ((0.6) * l15)));
    t6 = cmpl(S.stars[((Math.imul(l6, 4) + 3) | 0)], (0.92)) <= 0;
    if (t6) { pc = 288; continue L; }
    t7 = cmpl(l15, (0.8)) <= 0;
    if (t7) { pc = 288; continue L; }
    l17 = 1;
  case 192:
    t8 = l17 > 2;
    if (t8) { pc = 288; continue L; }
    add((l7 + l17), l9, S.PALE, ((0.4) / l17));
    add((l7 - l17), l9, S.PALE, ((0.4) / l17));
    add(l7, (l9 + l17), S.PALE, ((0.4) / l17));
    add(l7, (l9 - l17), S.PALE, ((0.4) / l17));
    l17 = (l17 + 1) | 0;
    pc = 192; continue L;
  case 288:
    l6 = (l6 + 1) | 0;
    pc = 40; continue L;
  case 294:
    bigGear((100.0), (238.0), (26.0), (l0 * (0.15)), (10), S.GEAR_FAR, S.GEAR_FAR_EDGE, 5, (0.9));
    bigGear((398.0), (22.0), (20.0), ((-l0) * (0.2)), (9), S.GEAR_FAR, S.GEAR_FAR_EDGE, 4, (0.9));
    bigGear((404.0), (236.0), (30.0), (l0 * (0.12)), (12), S.GEAR_FAR, S.GEAR_FAR_EDGE, (6), (0.9));
    glow((240.0), (113.0), (70.0), S.V1, ((0.35) + ((0.25) * l2)));
    glow((240.0), (113.0), (22.0), S.B2, ((0.25) + ((0.35) * l2)));
    l6 = (24);
    l7 = (((l0 * (3.141592653589793)) * (2.0)) / (240.0));
    l9 = ((d2i((l0 * (3.0))) % l6) | 0);
    l10 = 0;
  case 464:
    t9 = l10 >= l6;
    if (t9) { pc = 647; continue L; }
    l11 = (l7 + (((l10 * (3.141592653589793)) * (2.0)) / l6));
    t10 = J.Math_cos_D(l11);
    l13 = ((240.0) + (t10 * (76.0)));
    t11 = J.Math_sin_D(l11);
    l15 = ((113.0) + (t11 * (76.0)));
    l17 = S.RUNES[((l10 % S.RUNES.length) | 0)];
    t12 = l10 !== l9;
    if (t12) { pc = 547; continue L; }
    k0 = S.B3;
    pc = 587; continue L;
  case 547:
    t13 = J.Math_floorMod_II(((l10 - l9) | 0), l6);
    t14 = t13 === 1;
    if (t14) { pc = 578; continue L; }
    t15 = J.Math_floorMod_II(((l10 - l9) | 0), l6);
    t16 = t15 !== ((l6 - 1) | 0);
    if (t16) { pc = 584; continue L; }
  case 578:
    k0 = S.B2;
    pc = 587; continue L;
  case 584:
    k0 = S.V1;
  case 587:
    l18 = k0;
    l19 = 0;
  case 592:
    t17 = l19 >= (9);
    if (t17) { pc = 641; continue L; }
    t18 = ((l17 >> l19) & 1) === 0;
    if (t18) { pc = 635; continue L; }
    plot(((l13 - 1) + ((l19 % 3) | 0)), ((l15 - 1) + ((l19 / 3) | 0)), l18, 1);
  case 635:
    l19 = (l19 + 1) | 0;
    pc = 592; continue L;
  case 641:
    l10 = (l10 + 1) | 0;
    pc = 464; continue L;
  case 647:
    l10 = ((((l0 % (9.0)) / (9.0)) * (3.141592653589793)) * (2.0));
    l12 = 0;
  case 669:
    t19 = l12 >= (40);
    if (t19) { pc = 769; continue L; }
    l13 = (l10 - (l12 * (0.012)));
    l15 = (1 - (l12 / (40.0)));
    t20 = J.Math_cos_D(l13);
    l17 = ((240.0) + (t20 * (163.0)));
    t21 = J.Math_sin_D(l13);
    l19 = ((113.0) + (t21 * (94.0)));
    add(l17, l19, S.B4, ((0.55) * l15));
    add(l17, (l19 + 1), S.B3, ((0.25) * l15));
    l12 = (l12 + 1) | 0;
    pc = 669; continue L;
  case 769:
    l12 = ((l0 % (4.0)) / (4.0));
    t22 = new Array(3).fill(null);
    t23 = new Float64Array(2);
    t23[0] = 0;
    t23[1] = 1;
    t22[0] = t23;
    t24 = new Float64Array(2);
    t24[0] = (0.06);
    t24[1] = (0.5);
    t22[1] = t24;
    t25 = new Float64Array(2);
    t25[0] = (0.12);
    t25[1] = (0.25);
    t22[2] = t25;
    l14 = t22;
    l15 = l14;
    l16 = l15.length;
    l17 = 0;
  case 848:
    t26 = l17 >= l16;
    if (t26) { pc = 959; continue L; }
    l18 = l15[l17];
    l19 = (l12 - l18[0]);
    t27 = cmpg(l19, 0) >= 0;
    if (t27) { pc = 881; continue L; }
    pc = 953; continue L;
  case 881:
    t28 = cmpg(l19, (0.25)) >= 0;
    if (t28) { pc = 896; continue L; }
    k0 = S.B2;
    pc = 927; continue L;
  case 896:
    t29 = cmpg(l19, (0.55)) >= 0;
    if (t29) { pc = 911; continue L; }
    k0 = S.V1;
    pc = 927; continue L;
  case 911:
    t30 = cmpg(l19, (0.85)) >= 0;
    if (t30) { pc = 926; continue L; }
    k0 = S.V0;
    pc = 927; continue L;
  case 926:
    k0 = -1;
  case 927:
    l21 = k0;
    t31 = l21 < 0;
    if (t31) { pc = 953; continue L; }
    circle(((11.0) + (l19 * (38.0))), l21, l18[1]);
  case 953:
    l17 = (l17 + 1) | 0;
    pc = 848; continue L;
  case 959:
    l15 = ((((-l0) * (3.141592653589793)) * (2.0)) / (300.0));
    t32 = J.Math_floor_D((l0 * (6.0)));
    l17 = d2i(t32);
    t33 = new Float64Array((6));
    l18 = t33;
    t34 = new Float64Array((6));
    l19 = t34;
    t35 = new Float64Array((6));
    l20 = t35;
    l21 = 0;
  case 1007:
    t36 = l21 >= (6);
    if (t36) { pc = 1107; continue L; }
    l22 = ((l15 - (1.5707963267948966)) + ((l21 * (3.141592653589793)) / (3.0)));
    t37 = l18;
    t38 = l21;
    t39 = J.Math_cos_D(l22);
    t37[t38] = ((240.5) + (t39 * (61.0)));
    t40 = l19;
    t41 = l21;
    t42 = J.Math_sin_D(l22);
    t40[t41] = ((113.5) + (t42 * (61.0)));
    t43 = l20;
    t44 = l21;
    t45 = J.Math_sin_D(((l0 * (1.6)) - ((l21 * (3.141592653589793)) / (3.0))));
    t43[t44] = ((t45 + 1) / (2.0));
    l21 = (l21 + 1) | 0;
    pc = 1007; continue L;
  case 1107:
    l21 = 0;
  case 1110:
    t46 = l21 >= 2;
    if (t46) { pc = 1199; continue L; }
    l22 = 0;
  case 1119:
    t47 = l22 >= 3;
    if (t47) { pc = 1193; continue L; }
    l23 = ((l21 + Math.imul(l22, 2)) | 0);
    l24 = ((l21 + Math.imul(((((l22 + 1) | 0) % 3) | 0), 2)) | 0);
    dashedLine(l18[l23], l19[l23], l18[l24], l19[l24], ((l17 + Math.imul(l22, 2)) | 0), l20[l23], l20[l24]);
    l22 = (l22 + 1) | 0;
    pc = 1119; continue L;
  case 1193:
    l21 = (l21 + 1) | 0;
    pc = 1110; continue L;
  case 1199:
    l21 = 0;
  case 1202:
    t48 = l21 >= (6);
    if (t48) { pc = 1427; continue L; }
    l22 = l20[l21];
    t49 = cmpl(l22, (0.8)) <= 0;
    if (t49) { pc = 1258; continue L; }
    glow(l18[l21], l19[l21], (6.0), S.B3, (((0.6) * (l22 - (0.8))) / (0.2)));
  case 1258:
    t50 = J.Math_floorMod_JI(0n, 1);
    l24 = (t50 + ((((((l0 * (1.6)) - ((l21 * (3.141592653589793)) / (3.0))) - (1.5707963267948966)) % (6.283185307179586)) + (6.283185307179586)) % (6.283185307179586)));
    t51 = cmpg(l24, (1.2)) >= 0;
    if (t51) { pc = 1421; continue L; }
    l26 = (l24 / (1.2));
    l28 = 0;
  case 1320:
    t52 = l28 >= (6);
    if (t52) { pc = 1421; continue L; }
    l29 = (l26 - (l28 * (0.03)));
    t53 = cmpg(l29, 0) >= 0;
    if (t53) { pc = 1349; continue L; }
    pc = 1415; continue L;
  case 1349:
    t54 = l28 !== 0;
    k0 = (l18[l21] + (((240.0) - l18[l21]) * l29));
    k1 = (l19[l21] + (((113.0) - l19[l21]) * l29));
    if (t54) { pc = 1396; continue L; }
    k2 = S.B4;
    pc = 1399; continue L;
  case 1396:
    k2 = S.B3;
  case 1399:
    add(k0, k1, k2, ((0.9) * (1 - (l28 / (6.0)))));
  case 1415:
    l28 = (l28 + 1) | 0;
    pc = 1320; continue L;
  case 1421:
    l21 = (l21 + 1) | 0;
    pc = 1202; continue L;
  case 1427:
    l21 = (((l0 * (3.141592653589793)) * (2.0)) / (180.0));
    l23 = ((((-l0) * (3.141592653589793)) * (2.0)) / (7.0));
    l25 = 0;
  case 1461:
    t55 = l25 >= (12);
    if (t55) { pc = 1878; continue L; }
    l26 = ((l21 + ((l25 * (3.141592653589793)) / (6.0))) - (1.5707963267948966));
    t56 = J.Math_cos_D(l26);
    l28 = t56;
    t57 = J.Math_sin_D(l26);
    l30 = t57;
    t58 = ((l25 % 3) | 0) !== 0;
    if (t58) { pc = 1769; continue L; }
    l32 = ((240.0) + (l28 * (99.0)));
    l34 = ((113.0) + (l30 * (99.0)));
    smallGear(l32, l34, (5.0), (((-l0) * (1.2)) + l25), S.B2, S.B3, (8));
    t59 = mod(l26, (6.283185307179586));
    l36 = t59;
    l38 = (9.0);
    l40 = 0;
  case 1579:
    t60 = l40 >= 2;
    if (t60) { pc = 1637; continue L; }
    t61 = mod((l23 + (l40 * (3.141592653589793))), (6.283185307179586));
    l41 = t61;
    t62 = J.Math_abs_D((l36 - l41));
    l43 = t62;
    t63 = l38;
    t64 = J.Math_min_DD(l43, ((6.283185307179586) - l43));
    t65 = J.Math_min_DD(t63, t64);
    l38 = t65;
    l40 = (l40 + 1) | 0;
    pc = 1579; continue L;
  case 1637:
    t66 = cmpg(l38, (0.25)) >= 0;
    if (t66) { pc = 1766; continue L; }
    l40 = (1 - (l38 / (0.25)));
    glow(l32, l34, (9.0), S.B4, ((0.9) * l40));
    l42 = 0;
  case 1678:
    t67 = l42 >= 5;
    if (t67) { pc = 1766; continue L; }
    t68 = rand(l25, l42);
    l43 = ((t68 * (3.141592653589793)) * (2.0));
    t69 = ((2.0) + ((1 - l40) * (8.0)));
    t70 = rand(l25, ((l42 + (9)) | 0));
    l45 = (t69 + (t70 * (3.0)));
    t71 = l32;
    t72 = J.Math_cos_D(l43);
    t73 = (t71 + (t72 * l45));
    t74 = l34;
    t75 = J.Math_sin_D(l43);
    add(t73, (t74 + (t75 * l45)), S.B4, l40);
    l42 = (l42 + 1) | 0;
    pc = 1678; continue L;
  case 1766:
    pc = 1872; continue L;
  case 1769:
    t76 = J.Math_round_D(((240.0) + (l28 * (98.5))));
    l32 = ((Number(BigInt.asIntN(32, t76)) - 1) | 0);
    t77 = J.Math_round_D(((113.0) + (l30 * (98.5))));
    l33 = ((Number(BigInt.asIntN(32, t77)) - 1) | 0);
    l34 = 0;
  case 1808:
    t78 = l34 >= 3;
    if (t78) { pc = 1872; continue L; }
    l35 = 0;
  case 1817:
    t79 = l35 >= 3;
    if (t79) { pc = 1866; continue L; }
    t80 = l35 !== 1;
    k0 = ((l32 + l35) | 0);
    k1 = ((l33 + l34) | 0);
    if (t80) { pc = 1853; continue L; }
    t81 = l34 !== 1;
    if (t81) { pc = 1853; continue L; }
    k2 = S.B3;
    pc = 1856; continue L;
  case 1853:
    k2 = S.B1;
  case 1856:
    plot(k0, k1, k2, 1);
    l35 = (l35 + 1) | 0;
    pc = 1817; continue L;
  case 1866:
    l34 = (l34 + 1) | 0;
    pc = 1808; continue L;
  case 1872:
    l25 = (l25 + 1) | 0;
    pc = 1461; continue L;
  case 1878:
    t82 = J.Math_toRadians_D((80.0));
    l25 = t82;
    l27 = 0;
  case 1889:
    t83 = l27 >= 2;
    if (t83) { pc = 2255; continue L; }
    l28 = (l23 + (l27 * (3.141592653589793)));
    l30 = 0;
  case 1910:
    t84 = cmpg(l30, l25) > 0;
    if (t84) { pc = 2211; continue L; }
    l32 = (l30 / l25);
    t85 = cmpg(l32, (0.06)) >= 0;
    if (t85) { pc = 1940; continue L; }
    k0 = S.PALE;
    pc = 1988; continue L;
  case 1940:
    t86 = cmpg(l32, (0.22)) >= 0;
    if (t86) { pc = 1955; continue L; }
    k0 = S.B4;
    pc = 1988; continue L;
  case 1955:
    t87 = cmpg(l32, (0.45)) >= 0;
    if (t87) { pc = 1970; continue L; }
    k0 = S.B3;
    pc = 1988; continue L;
  case 1970:
    t88 = cmpg(l32, (0.72)) >= 0;
    if (t88) { pc = 1985; continue L; }
    k0 = S.B2;
    pc = 1988; continue L;
  case 1985:
    k0 = S.B1;
  case 1988:
    l34 = k0;
    t89 = cmpg(l32, (0.22)) >= 0;
    if (t89) { pc = 2003; continue L; }
    k0 = 3;
    pc = 2017; continue L;
  case 2003:
    t90 = cmpg(l32, (0.6)) >= 0;
    if (t90) { pc = 2016; continue L; }
    k0 = 2;
    pc = 2017; continue L;
  case 2016:
    k0 = 1;
  case 2017:
    l35 = k0;
    l36 = (l28 + l30);
    t91 = J.Math_cos_D(l36);
    l38 = t91;
    t92 = J.Math_sin_D(l36);
    l40 = t92;
    l42 = 0;
  case 2043:
    t93 = l42 >= l35;
    if (t93) { pc = 2115; continue L; }
    t94 = l42 !== 1;
    k0 = (91.5);
    if (t94) { pc = 2063; continue L; }
    k1 = 1;
    pc = 2076; continue L;
  case 2063:
    t95 = l42 !== 2;
    if (t95) { pc = 2075; continue L; }
    k1 = (-1.0);
    pc = 2076; continue L;
  case 2075:
    k1 = 0;
  case 2076:
    l43 = (k0 + k1);
    t96 = J.Math_floor_D(((240.5) + (l38 * l43)));
    t97 = J.Math_floor_D(((113.5) + (l40 * l43)));
    plot(t96, t97, l34, 1);
    l42 = (l42 + 1) | 0;
    pc = 2043; continue L;
  case 2115:
    t98 = cmpg(l32, (0.5)) >= 0;
    if (t98) { pc = 2200; continue L; }
    add(((240.5) + (l38 * (88.5))), ((113.5) + (l40 * (88.5))), S.V3, ((0.35) * (1 - (l32 * (2.0)))));
    add(((240.5) + (l38 * (94.5))), ((113.5) + (l40 * (94.5))), S.V3, ((0.35) * (1 - (l32 * (2.0)))));
  case 2200:
    l30 = (l30 + (0.004));
    pc = 1910; continue L;
  case 2211:
    t99 = J.Math_cos_D(l28);
    t100 = ((240.0) + (t99 * (91.5)));
    t101 = J.Math_sin_D(l28);
    glow(t100, ((113.0) + (t101 * (91.5))), (7.0), S.B4, (0.8));
    l27 = (l27 + 1) | 0;
    pc = 1889; continue L;
  case 2255:
    l27 = 0;
  case 2258:
    t102 = l27 >= (44);
    if (t102) { pc = 2521; continue L; }
    t103 = rand(l27, 1);
    l28 = ((7.0) + (t103 * (7.0)));
    t104 = (l0 / l28);
    t105 = rand(l27, 2);
    t106 = mod((t104 + t105), 1);
    l30 = t106;
    t107 = rand(l27, 3);
    t108 = ((122.0) + (t107 * (236.0)));
    t109 = l0;
    t110 = rand(l27, 4);
    t111 = J.Math_sin_D(((t109 * ((0.5) + t110)) + l27));
    l32 = (t108 + (t111 * (3.0)));
    l34 = ((187.0) - (l30 * (150.0)));
    l36 = (((l32 + (0.5)) - (240.0)) / (136.0));
    l38 = (((l34 + (0.5)) - (113.0)) / (76.0));
    t112 = cmpl(((l36 * l36) + (l38 * l38)), (1.25)) <= 0;
    if (t112) { pc = 2403; continue L; }
    pc = 2515; continue L;
  case 2403:
    t113 = cmpg(l30, (0.12)) >= 0;
    if (t113) { pc = 2418; continue L; }
    k0 = S.B1;
    pc = 2451; continue L;
  case 2418:
    t114 = cmpg(l30, (0.55)) >= 0;
    if (t114) { pc = 2433; continue L; }
    k0 = S.B3;
    pc = 2451; continue L;
  case 2433:
    t115 = cmpg(l30, (0.8)) >= 0;
    if (t115) { pc = 2448; continue L; }
    k0 = S.B2;
    pc = 2451; continue L;
  case 2448:
    k0 = S.B1;
  case 2451:
    l40 = k0;
    t116 = lcmp(BigInt.asIntN(64, BigInt.asIntN(64, d2l((l0 * (10.0))) + BigInt(l27)) % (17n)), 0n) !== 0;
    if (t116) { pc = 2477; continue L; }
    l40 = S.B4;
  case 2477:
    plot(l32, l34, l40, 1);
    t117 = rand(l27, 5);
    t118 = cmpl(t117, (0.6)) <= 0;
    if (t118) { pc = 2515; continue L; }
    add(l32, (l34 + 1), S.B2, (0.4));
  case 2515:
    l27 = (l27 + 1) | 0;
    pc = 2258; continue L;
  case 2521:
    l27 = 0;
  case 2524:
    t119 = l27 >= (18);
    if (t119) { pc = 2654; continue L; }
    t120 = rand(l27, (11));
    l28 = ((6.0) + (t120 * (5.0)));
    t121 = (l0 / l28);
    t122 = rand(l27, (12));
    t123 = mod((t121 + t122), 1);
    l30 = t123;
    t124 = rand(l27, (13));
    l32 = (((t124 * (3.141592653589793)) * (2.0)) + (l0 * (0.05)));
    l34 = ((8.0) + (l30 * (70.0)));
    t125 = J.Math_cos_D(l32);
    t126 = ((240.0) + (t125 * l34));
    t127 = J.Math_sin_D(l32);
    t128 = ((113.0) + ((t127 * l34) * (0.9)));
    t129 = S.V3;
    t130 = J.Math_sin_D((l30 * (3.141592653589793)));
    add(t126, t128, t129, ((0.7) * t130));
    l27 = (l27 + 1) | 0;
    pc = 2524; continue L;
  case 2654:
    l27 = 0;
  case 2657:
    t131 = l27 >= (30);
    if (t131) { pc = 2772; continue L; }
    t132 = rand(l27, (21));
    l28 = ((20.0) + (t132 * (20.0)));
    t133 = (l0 / l28);
    t134 = rand(l27, (22));
    t135 = mod((t133 + t134), 1);
    l30 = t135;
    t136 = rand(l27, (23));
    t137 = mod(((t136 * (480.0)) + (l30 * (40.0))), (480.0));
    t138 = rand(l27, (24));
    t139 = mod(((t138 * (270.0)) - (l30 * (30.0))), (270.0));
    t140 = S.V2;
    t141 = J.Math_sin_D((l30 * (3.141592653589793)));
    add(t137, t139, t140, ((0.35) * t141));
    l27 = (l27 + 1) | 0;
    pc = 2657; continue L;
  case 2772:
    bigGear((240.0), (113.0), (13.0), (l0 * (0.5)), (12), S.B2, S.B3, (6), 1);
    l27 = 0;
  case 2803:
    t142 = l27 >= (6);
    if (t142) { pc = 2896; continue L; }
    l28 = ((l15 - (1.5707963267948966)) + ((l27 * (3.141592653589793)) / (3.0)));
    t143 = J.Math_cos_D(l28);
    t144 = ((240.0) + (t143 * (61.0)));
    t145 = J.Math_sin_D(l28);
    t146 = ((l27 % 2) | 0) !== 1;
    k0 = t144;
    k1 = ((113.0) + (t145 * (61.0)));
    k2 = (3.5);
    k3 = (l0 * (1.5));
    if (t146) { pc = 2876; continue L; }
    k4 = 1;
    pc = 2877; continue L;
  case 2876:
    k4 = -1;
  case 2877:
    smallGear(k0, k1, k2, (k3 * k4), S.B2, S.B3, (6));
    l27 = (l27 + 1) | 0;
    pc = 2803; continue L;
  case 2896:
    l27 = 0;
  case 2899:
    t147 = l27 >= 3;
    if (t147) { pc = 3143; continue L; }
    l28 = ((0.5) + (l27 * (0.17)));
    l30 = (l27 * (2.1));
    l32 = 0;
    l34 = 0;
    l36 = 0;
    l37 = 0;
  case 2939:
    t148 = l37 >= (14);
    if (t148) { pc = 3116; continue L; }
    l38 = (((l0 * l28) + l30) - (l37 * (0.04)));
    t149 = J.Math_cos_D(l38);
    l40 = ((240.0) + (t149 * (((40) + Math.imul(l27, (9))) | 0)));
    t150 = J.Math_sin_D(l38);
    t151 = l27 === 1;
    k0 = (113.0);
    k1 = (t150 * (((14) + Math.imul(l27, 5)) | 0));
    if (t151) { pc = 3011; continue L; }
    k2 = 1;
    pc = 3012; continue L;
  case 3011:
    k2 = -1;
  case 3012:
    t152 = (k0 + (k1 * k2));
    t153 = J.Math_cos_D(l38);
    l42 = (t152 + ((t153 * ((l27 - 1) | 0)) * (6.0)));
    t154 = J.Math_sin_D(l38);
    t155 = cmpl(t154, 0) <= 0;
    if (t155) { pc = 3047; continue L; }
    k0 = 1;
    pc = 3048; continue L;
  case 3047:
    k0 = 0;
  case 3048:
    l44 = k0;
    t156 = l37 !== 0;
    if (t156) { pc = 3067; continue L; }
    l36 = l44;
    l32 = l40;
    l34 = l42;
  case 3067:
    t157 = l37 !== 0;
    k0 = l40;
    k1 = l42;
    if (t157) { pc = 3082; continue L; }
    k2 = S.B4;
    pc = 3085; continue L;
  case 3082:
    k2 = S.V3;
  case 3085:
    t158 = l44 === 0;
    k3 = (1 - (l37 / (14.0)));
    if (t158) { pc = 3103; continue L; }
    k4 = 1;
    pc = 3106; continue L;
  case 3103:
    k4 = (0.45);
  case 3106:
    add(k0, k1, k2, (k3 * k4));
    l37 = (l37 + 1) | 0;
    pc = 2939; continue L;
  case 3116:
    t159 = l36 === 0;
    if (t159) { pc = 3137; continue L; }
    glow(l32, l34, (5.0), S.B3, (0.5));
  case 3137:
    l27 = (l27 + 1) | 0;
    pc = 2899; continue L;
  case 3143:
    l27 = (l0 % (3.3));
    t160 = cmpg(l27, (0.35)) >= 0;
    if (t160) { pc = 3555; continue L; }
    t161 = { __new: 'Random' };
    J.Random_init(t161, d2l((l0 * (25.0))));
    l29 = t161;
    l30 = ((d2i((l0 / (3.3))) % (6)) | 0);
    l31 = ((l15 - (1.5707963267948966)) + ((l30 * (3.141592653589793)) / (3.0)));
    l33 = (l31 + (2.0943951023931953));
    t162 = J.Math_cos_D(l31);
    l35 = ((240.0) + (t162 * (61.0)));
    t163 = J.Math_sin_D(l31);
    l37 = ((113.0) + (t163 * (61.0)));
    t164 = J.Math_cos_D(l33);
    l39 = ((240.0) + (t164 * (61.0)));
    t165 = J.Math_sin_D(l33);
    l41 = ((113.0) + (t165 * (61.0)));
    l43 = (1 - (l27 / (0.35)));
    l45 = l35;
    l47 = l37;
    l49 = 1;
  case 3294:
    t166 = l49 > (12);
    if (t166) { pc = 3525; continue L; }
    l50 = (l49 / (12.0));
    t167 = l49 !== (12);
    if (t167) { pc = 3322; continue L; }
    k0 = l39;
    pc = 3347; continue L;
  case 3322:
    t168 = (l35 + ((l39 - l35) * l50));
    t169 = J.Random_nextDouble(l29);
    k0 = (t168 + ((t169 * (8.0)) - (4.0)));
  case 3347:
    l52 = k0;
    t170 = l49 !== (12);
    if (t170) { pc = 3361; continue L; }
    k0 = l41;
    pc = 3386; continue L;
  case 3361:
    t171 = (l37 + ((l41 - l37) * l50));
    t172 = J.Random_nextDouble(l29);
    k0 = (t171 + ((t172 * (8.0)) - (4.0)));
  case 3386:
    l54 = k0;
    t173 = J.Math_abs_D((l52 - l45));
    t174 = J.Math_abs_D((l54 - l47));
    t175 = J.Math_max_DD(t173, t174);
    l56 = ((d2i(t175) + 1) | 0);
    l57 = 0;
  case 3415:
    t176 = l57 >= l56;
    if (t176) { pc = 3511; continue L; }
    l58 = (l57 / l56);
    l60 = (l45 + ((l52 - l45) * l58));
    l62 = (l47 + ((l54 - l47) * l58));
    add(l60, l62, S.PALE, l43);
    add((l60 + 1), l62, S.V3, (l43 * (0.4)));
    add(l60, (l62 + 1), S.V3, (l43 * (0.4)));
    l57 = (l57 + 1) | 0;
    pc = 3415; continue L;
  case 3511:
    l45 = l52;
    l47 = l54;
    l49 = (l49 + 1) | 0;
    pc = 3294; continue L;
  case 3525:
    glow(l35, l37, (8.0), S.V3, l43);
    glow(l39, l41, (8.0), S.V3, l43);
  case 3555:
    t177 = cmpl(l12, (0.95)) > 0;
    if (t177) { pc = 3573; continue L; }
    t178 = cmpg(l12, (0.08)) >= 0;
    if (t178) { pc = 3585; continue L; }
  case 3573:
    circle((62.0), S.V3, (0.6));
  case 3585:
    l29 = 0;
  case 3588:
    t179 = l29 >= S.veins.length;
    if (t179) { pc = 3736; continue L; }
    l30 = S.veins[l29];
    l31 = ((l30.length / 2) | 0);
    l32 = 0;
  case 3615:
    t180 = l32 >= l31;
    if (t180) { pc = 3730; continue L; }
    l33 = (l32 / l31);
    t181 = J.Math_pow_DD(((l33 - ((l0 % (2.4)) / (0.9))) * (5.0)), (2.0));
    t182 = J.Math_exp_D((-t181));
    l35 = t182;
    l37 = (((0.08) + (((0.3) * l4) * (1 - l33))) + ((0.35) * l35));
    t183 = ((l29 % 4) | 0) === 0;
    k0 = l30[Math.imul(l32, 2)];
    k1 = l30[((Math.imul(l32, 2) + 1) | 0)];
    if (t183) { pc = 3712; continue L; }
    k2 = (8001584);
    pc = 3715; continue L;
  case 3712:
    k2 = (1993574);
  case 3715:
    add(k0, k1, k2, (l37 * (0.7)));
    l32 = (l32 + 1) | 0;
    pc = 3615; continue L;
  case 3730:
    l29 = (l29 + 2) | 0;
    pc = 3588; continue L;
  case 3736:
    t184 = J.Math_sin_D((l0 * (0.37)));
    l29 = (t184 * (1.5));
    t185 = J.Math_sin_D(((l0 * (0.23)) + 1));
    l31 = (t185 * 1);
    l33 = ((240.0) + l29);
    l35 = ((113.0) + l31);
    l37 = (-12);
  case 3784:
    t186 = l37 > (12);
    if (t186) { pc = 3977; continue L; }
    l38 = (-12);
  case 3795:
    t187 = l38 > (12);
    if (t187) { pc = 3971; continue L; }
    t188 = J.Math_sqrt_D(((Math.imul(l38, l38) + Math.imul(l37, l37)) | 0));
    l39 = t188;
    t189 = cmpl(l39, (11.5)) <= 0;
    if (t189) { pc = 3831; continue L; }
    pc = 3965; continue L;
  case 3831:
    t190 = cmpl(l39, (10.5)) <= 0;
    if (t190) { pc = 3862; continue L; }
    plot((l33 + l38), (l35 + l37), (328456), 1);
    pc = 3965; continue L;
  case 3862:
    t191 = J.Math_atan2_DD(l37, l38);
    t192 = J.Math_sin_D(((t191 * (9.0)) + (l0 * (0.6))));
    l41 = ((t192 + 1) / (2.0));
    l43 = ((0.35) + ((0.45) * (1 - (l39 / (11.0)))));
    l45 = ((0.7) + ((0.3) * l4));
    t193 = mix3((5234888), (l43 * l45), (10215562), (((0.2) * l41) * l45));
    l47 = t193;
    plot((l33 + l38), (l35 + l37), l47, 1);
  case 3965:
    l38 = (l38 + 1) | 0;
    pc = 3795; continue L;
  case 3971:
    l37 = (l37 + 1) | 0;
    pc = 3784; continue L;
  case 3977:
    l37 = ((1.2) + (1 * l4));
    t194 = l33;
    t195 = J.Math_sin_D((l0 * (0.37)));
    l39 = (t194 + (t195 * (3.5)));
    t196 = l35;
    t197 = J.Math_sin_D(((l0 * (0.23)) + 1));
    l41 = (t196 + (t197 * (1.5)));
    l43 = (-9);
  case 4027:
    t198 = l43 > (9);
    if (t198) { pc = 4116; continue L; }
    t199 = l37;
    t200 = J.Math_max_DD(0, (1 - ((l43 / (9.0)) * (l43 / (9.0)))));
    t201 = J.Math_sqrt_D(t200);
    l44 = (t199 * t201);
    l46 = (-3);
  case 4067:
    t202 = l46 > 3;
    if (t202) { pc = 4110; continue L; }
    t203 = J.Math_abs_I(l46);
    t204 = cmpg(t203, l44) > 0;
    if (t204) { pc = 4104; continue L; }
    plot((l39 + l46), (l41 + l43), (328456), 1);
  case 4104:
    l46 = (l46 + 1) | 0;
    pc = 4067; continue L;
  case 4110:
    l43 = (l43 + 1) | 0;
    pc = 4027; continue L;
  case 4116:
    plot((l39 - (4.0)), (l41 - (4.0)), (15269880), 1);
    plot((l39 - (3.0)), (l41 - (4.0)), (10479834), 1);
    l43 = (l0 % (6.0));
    t205 = cmpg(l43, (0.45)) >= 0;
    if (t205) { pc = 4174; continue L; }
    k0 = 1;
    pc = 4175; continue L;
  case 4174:
    k0 = 0;
  case 4175:
    l45 = k0;
    t206 = l45 === 0;
    if (t206) { pc = 4320; continue L; }
    t207 = J.Math_sin_D(((l43 / (0.45)) * (3.141592653589793)));
    l46 = t207;
    l48 = ((10.5) * (1 - l46));
    l50 = (-11);
  case 4211:
    t208 = l50 > (11);
    if (t208) { pc = 4320; continue L; }
    l51 = (-11);
  case 4222:
    t209 = l51 > (11);
    if (t209) { pc = 4314; continue L; }
    t210 = J.Math_sqrt_D(((Math.imul(l51, l51) + Math.imul(l50, l50)) | 0));
    t211 = cmpl(t210, (10.5)) <= 0;
    if (t211) { pc = 4254; continue L; }
    pc = 4308; continue L;
  case 4254:
    t212 = J.Math_abs_I(l50);
    t213 = cmpl(t212, l48) < 0;
    if (t213) { pc = 4308; continue L; }
    t214 = (l33 + l51);
    t215 = (l35 + l50);
    t216 = J.Math_abs_I(l50);
    t217 = J.Math_abs_D((t216 - l48));
    t218 = cmpg(t217, 1) >= 0;
    k0 = t214;
    k1 = t215;
    if (t218) { pc = 4301; continue L; }
    k2 = S.B1;
    pc = 4304; continue L;
  case 4301:
    k2 = (1708578);
  case 4304:
    plot(k0, k1, k2, 1);
  case 4308:
    l51 = (l51 + 1) | 0;
    pc = 4222; continue L;
  case 4314:
    l50 = (l50 + 1) | 0;
    pc = 4211; continue L;
  case 4320:
    t219 = l45 === 0;
    k0 = l39;
    k1 = l41;
    k2 = (26.0);
    k3 = (5234888);
    k4 = ((0.18) + ((0.25) * l4));
    if (t219) { pc = 4351; continue L; }
    k5 = (0.3);
    pc = 4352; continue L;
  case 4351:
    k5 = 1;
  case 4352:
    glow(k0, k1, k2, k3, (k4 * k5));
    l46 = 0;
  case 4359:
    t220 = l46 >= (9);
    if (t220) { pc = 4536; continue L; }
    t221 = rand(l46, (41));
    l47 = t221;
    t222 = rand(l46, (42));
    l49 = t222;
    t223 = rand(l46, (43));
    l51 = t223;
    l53 = ((4.0) + (l47 * (6.0)));
    t224 = mod(((l49 * (480.0)) + (l0 * l53)), (560.0));
    l55 = (t224 - (40.0));
    t225 = ((40.0) + (l51 * (190.0)));
    t226 = J.Math_sin_D(((l0 * (0.5)) + l46));
    l57 = (t225 + (t226 * (8.0)));
    l59 = 0;
  case 4460:
    t227 = l59 >= (10);
    if (t227) { pc = 4530; continue L; }
    t228 = (l55 - Math.imul(l59, 4));
    t229 = l57;
    t230 = J.Math_sin_D((l0 + (l59 * (0.6))));
    glow(t228, (t229 + (t230 * (2.0))), ((9.0) - (l59 * (0.5))), (1993574), ((0.12) * (1 - (l59 / (10.0)))));
    l59 = (l59 + 2) | 0;
    pc = 4460; continue L;
  case 4530:
    l46 = (l46 + 1) | 0;
    pc = 4359; continue L;
  case 4536:
    l46 = 0;
  case 4539:
    t231 = l46 >= (30);
    if (t231) { pc = 4691; continue L; }
    t232 = rand(l46, (51));
    l47 = ((10.0) + (t232 * (10.0)));
    t233 = (l0 / l47);
    t234 = rand(l46, (52));
    t235 = mod((t233 + t234), 1);
    l49 = t235;
    t236 = rand(l46, (53));
    t237 = (t236 * (480.0));
    t238 = J.Math_sin_D(((l0 * (0.8)) + l46));
    l51 = (t237 + (t238 * (5.0)));
    l53 = ((280.0) - (l49 * (290.0)));
    t239 = J.Math_sin_D((l49 * (3.141592653589793)));
    t240 = J.Math_sin_D(((l0 * (6.0)) + l46));
    l55 = (t239 * ((0.5) + ((0.5) * t240)));
    t241 = ((l46 % 2) | 0) !== 1;
    k0 = l51;
    k1 = l53;
    if (t241) { pc = 4673; continue L; }
    k2 = (5234888);
    pc = 4676; continue L;
  case 4673:
    k2 = S.B3;
  case 4676:
    add(k0, k1, k2, (l55 * (0.8)));
    l46 = (l46 + 1) | 0;
    pc = 4539; continue L;
  case 4691:
    return;
  }
}

function clamp(l0) {
  let pc = 0; let t1, t2, k0;
  L: for (;;) switch (pc) {
  case 0:
    t1 = cmpg(l0, 0) >= 0;
    if (t1) { pc = 10; continue L; }
    k0 = 0;
    pc = 26; continue L;
  case 10:
    t2 = cmpl(l0, (255.0)) <= 0;
    if (t2) { pc = 24; continue L; }
    k0 = (255);
    pc = 26; continue L;
  case 24:
    k0 = d2i(l0);
  case 26:
    return k0;
  }
}

function mix3(l0, l1, l3, l4) {
  let pc = 0; let t1, t2, t3, t4, t5;
  L: for (;;) switch (pc) {
  case 0:
    t1 = clamp(((((l0 >> (16)) & (255)) * l1) + (((l3 >> (16)) & (255)) * l4)));
    t2 = (t1 << (16));
    t3 = clamp(((((l0 >> (8)) & (255)) * l1) + (((l3 >> (8)) & (255)) * l4)));
    t4 = (t2 | (t3 << (8)));
    t5 = clamp((((l0 & (255)) * l1) + ((l3 & (255)) * l4)));
    return (t4 | t5);
  }
}

function heartbeat(l0) {
  let pc = 0; let l2, t1, t2, t3, t4, t5;
  L: for (;;) switch (pc) {
  case 0:
    l2 = (l0 % (2.4));
    t1 = J.Math_pow_DD(((l2 - (0.1)) / (0.06)), (2.0));
    t2 = J.Math_exp_D((-t1));
    t3 = J.Math_pow_DD(((l2 - (0.38)) / (0.07)), (2.0));
    t4 = J.Math_exp_D((-t3));
    t5 = J.Math_max_DD(t2, ((0.7) * t4));
    return t5;
  }
}

function bakeVignette() {
  let pc = 0; let l0, l1, l2, l3, l5, l7, l9, t1, t2, t3, t4, t5, t6, t7, t8, t9, t10;
  L: for (;;) switch (pc) {
  case 0:
    t1 = { __new: 'NativeImage' };
    J.NativeImage_init(t1, (480), (270), 0);
    l0 = t1;
    l1 = 0;
  case 17:
    t2 = l1 >= (270);
    if (t2) { pc = 128; continue L; }
    l2 = 0;
  case 26:
    t3 = l2 >= (480);
    if (t3) { pc = 122; continue L; }
    l3 = ((l2 - (240.0)) / (260.0));
    l5 = ((l1 - (120.0)) / (150.0));
    t4 = J.Math_sqrt_D(((l3 * l3) + (l5 * l5)));
    l7 = t4;
    t5 = J.Math_max_DD(0, ((l7 - (0.65)) / (0.7)));
    t6 = J.Math_min_DD(1, t5);
    l9 = (t6 * (0.68));
    t7 = l0;
    t8 = l2;
    t9 = l1;
    t10 = clamp((l9 * (255.0)));
    J.NativeImage_setPixelRGBA(t7, t8, t9, ((t10 << (24)) | (525061)));
    l2 = (l2 + 1) | 0;
    pc = 26; continue L;
  case 122:
    l1 = (l1 + 1) | 0;
    pc = 17; continue L;
  case 128:
    return l0;
  }
}

function bakeGlow() {
  let pc = 0; let l0, l1, l3, l4, l5, l7, t1, t2, t3, t4, t5, t6, t7, t8, t9;
  L: for (;;) switch (pc) {
  case 0:
    t1 = { __new: 'NativeImage' };
    J.NativeImage_init(t1, (32), (32), 0);
    l0 = t1;
    l1 = (15.5);
    l3 = 0;
  case 19:
    t2 = l3 >= (32);
    if (t2) { pc = 113; continue L; }
    l4 = 0;
  case 28:
    t3 = l4 >= (32);
    if (t3) { pc = 107; continue L; }
    t4 = J.Math_sqrt_D((((l4 - l1) * (l4 - l1)) + ((l3 - l1) * (l3 - l1))));
    l5 = (t4 / (16.0));
    t5 = J.Math_max_DD(0, (1 - l5));
    l7 = t5;
    t6 = l0;
    t7 = l4;
    t8 = l3;
    t9 = clamp(((l7 * l7) * (255.0)));
    J.NativeImage_setPixelRGBA(t6, t7, t8, ((t9 << (24)) | (16777215)));
    l4 = (l4 + 1) | 0;
    pc = 28; continue L;
  case 107:
    l3 = (l3 + 1) | 0;
    pc = 19; continue L;
  case 113:
    return l0;
  }
}

function grade(l0) {
  let pc = 0; let l1, l3, l5, l7, t1, t2, t3, t4, t5;
  L: for (;;) switch (pc) {
  case 0:
    l1 = ((l0 >> (16)) & (255));
    l3 = ((l0 >> (8)) & (255));
    l5 = (l0 & (255));
    l7 = (((l1 + l3) + l5) / (3.0));
    l1 = (((l1 * (0.75)) + (l7 * (0.25))) * (0.85));
    l3 = (((l3 * (0.75)) + (l7 * (0.25))) * (0.9));
    l5 = (((l5 * (0.75)) + (l7 * (0.25))) * (0.95));
    t1 = clamp(l1);
    t2 = (t1 << (16));
    t3 = clamp(l3);
    t4 = (t2 | (t3 << (8)));
    t5 = clamp(l5);
    return (t4 | t5);
  }
}

function circle(l0, l2, l3) {
  let pc = 0; let l5, l7, t1, t2, t3, t4, t5;
  L: for (;;) switch (pc) {
  case 0:
    l5 = ((0.5) / l0);
    l7 = 0;
  case 10:
    t1 = cmpg(l7, (6.283185307179586)) >= 0;
    if (t1) { pc = 62; continue L; }
    t2 = J.Math_cos_D(l7);
    t3 = J.Math_floor_D(((240.5) + (t2 * l0)));
    t4 = J.Math_sin_D(l7);
    t5 = J.Math_floor_D(((113.5) + (t4 * l0)));
    plot(t3, t5, l2, l3);
    l7 = (l7 + l5);
    pc = 10; continue L;
  case 62:
    return;
  }
}

function plot(l0, l2, l4, l5) {
  let pc = 0;
  let l11, l12, l13, l14, l15, l16, l17, l18, l20, l7, l8, l9;
  let t1, t2, t3, t4, t5, t6, t7, t8, t9, t10, t11, t12;
  let t13, t14, t15, t16, t17, t18, t19, t20, t21, t22, t23, t24;
  let t25;
  L: for (;;) switch (pc) {
  case 0:
    t1 = J.Math_floor_D(l0);
    l7 = d2i(t1);
    t2 = J.Math_floor_D(l2);
    l8 = d2i(t2);
    t3 = l7 < 0;
    if (t3) { pc = 49; continue L; }
    t4 = l8 < 0;
    if (t4) { pc = 49; continue L; }
    t5 = l7 >= (480);
    if (t5) { pc = 49; continue L; }
    t6 = l8 >= (270);
    if (t6) { pc = 49; continue L; }
    t7 = cmpg(l5, (0.004)) > 0;
    if (t7) { pc = 50; continue L; }
  case 49:
    return;
  case 50:
    t8 = J.Math_min_DD(1, l5);
    l9 = t8;
    l11 = ((Math.imul(l8, (480)) + l7) | 0);
    l12 = S.buf[l11];
    l13 = ((l12 >>> (24)) | 0);
    t9 = l13 !== 0;
    if (t9) { pc = 134; continue L; }
    t10 = J.Math_round_D((l9 * (255.0)));
    l14 = Number(BigInt.asIntN(32, t10));
    l15 = ((l4 >> (16)) & (255));
    l16 = ((l4 >> (8)) & (255));
    l17 = (l4 & (255));
    pc = 275; continue L;
  case 134:
    l18 = (l13 / (255.0));
    l20 = (l9 + (l18 * (1 - l9)));
    l15 = d2i((((((l4 >> (16)) & (255)) * l9) + ((((l12 >> (16)) & (255)) * l18) * (1 - l9))) / l20));
    l16 = d2i((((((l4 >> (8)) & (255)) * l9) + ((((l12 >> (8)) & (255)) * l18) * (1 - l9))) / l20));
    l17 = d2i(((((l4 & (255)) * l9) + (((l12 & (255)) * l18) * (1 - l9))) / l20));
    t11 = J.Math_round_D((l20 * (255.0)));
    l14 = Number(BigInt.asIntN(32, t11));
  case 275:
    t12 = S.buf;
    t13 = l11;
    t14 = clamp(l14);
    t15 = (t14 << (24));
    t16 = clamp(l15);
    t17 = (t15 | (t16 << (16)));
    t18 = clamp(l16);
    t19 = (t17 | (t18 << (8)));
    t20 = clamp(l17);
    t12[t13] = (t19 | t20);
    t21 = S.marked[l11] !== 0;
    if (t21) { pc = 373; continue L; }
    S.marked[l11] = 1;
    t22 = S.dirtyCount !== S.dirty.length;
    if (t22) { pc = 358; continue L; }
    t23 = J.Arrays_copyOf_AI(S.dirty, Math.imul(S.dirty.length, 2));
    S.dirty = t23;
  case 358:
    t24 = S.dirtyCount;
    t25 = S.dirty;
    S.dirtyCount = ((t24 + 1) | 0);
    t25[t24] = l11;
  case 373:
    return;
  }
}


export const EyeCore = {
  S,
  init() {
    clinit();
  },
  gradeImage,
  bakeNebula,
  bakeVignette,
  bakeGlow,
  bakeStarsAndVeins,
  paint,
  toAbgr,
};
