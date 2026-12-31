// STUB de prueba (NO es el archivo real): solo lo que calculateStrike necesita, con las bases 2026 leídas en month-model-v3.js/ruleFor.
export const fixedConcepts=[['salary','Salario Base'],['seniority','Antigüedad'],['fixed-premium','Prima Fija'],['special-fixed','Plus Especial'],['aac','Cto. Atención Cliente'],['polyvalence','Pr.Polivalencia AAC']].map(([id,name])=>({id,name,kind:'fixed'}));
export function ruleFor(c,period){const month=+period.slice(5);
 const base={salary:month<=3?1459.67:1485.15,'fixed-premium':167.03,'special-fixed':287.51,aac:133.10,polyvalence:75.14}[c.id];
 if(c.id==='seniority')return {formula:'seniority',quarterRate:month<=3?72.99:74.26,bienniumRate:month<=3?36.49:37.13};
 return base===undefined?null:{formula:'proportional',base};}
