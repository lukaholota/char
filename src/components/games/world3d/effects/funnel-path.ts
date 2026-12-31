/// Лійка вітру: вісь гойдається, а радіус росте вгору. Одна міра для обʼєму й для сміття, яке він несе. high — частка висоти.
export const READ_FUNNEL = /* glsl */ `
vec2 findFunnelAxis(float high, float age, float lean, vec3 feet){ float turn=dot(feet.xz,vec2(1.7,2.3)); float bend=age*.7+turn; return lean*high*(high*vec2(sin(bend),cos(bend*.83))+.4*vec2(sin(age*1.6+high*4.2+turn),cos(age*1.35+high*3.4+turn*2.))); }
float findFunnelGirth(float high){ return mix(.2,1.,pow(clamp(high,0.,1.2),1.7))+.1*exp(-high*16.); }`;
