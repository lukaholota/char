/// Тління на шкірі мерця: синці, трупна зелень і запекла кров по плямах розгортки.
export const ROT_GLSL = /* glsl */ `
float rotDice(vec2 at){ return fract(sin(dot(at,vec2(127.1,311.7)))*43758.5453); }
float rotNoise(vec2 at){ vec2 home=floor(at), step_=smoothstep(0.,1.,fract(at)); return mix(mix(rotDice(home),rotDice(home+vec2(1,0)),step_.x),mix(rotDice(home+vec2(0,1)),rotDice(home+1.),step_.x),step_.y); }
vec3 rotSkin(vec3 albedo,vec2 at){
  float fine=rotNoise(at*83.)*.65+rotNoise(at*191.)*.35; vec2 torn=at+(vec2(rotNoise(at*37.),rotNoise(at*37.+9.))-.5)*.06;
  float blot=rotNoise(torn*11.)*.65+rotNoise(torn*31.+3.)*.35, sore=rotNoise(torn*17.+11.)*.6+rotNoise(torn*53.)*.25+fine*.15;
  albedo*=mix(vec3(1.),vec3(.62,.47,.5),smoothstep(.45,.8,blot))*(.74+fine*.45);
  albedo=mix(albedo,albedo*vec3(.82,.86,.62),smoothstep(.5,.8,rotNoise(torn*7.+5.)));
  albedo*=mix(vec3(1.),vec3(.5,.3,.25),smoothstep(.66,.73,sore));
  return mix(albedo,vec3(.045,.007,.004),smoothstep(.73,.77,sore));
}`;
