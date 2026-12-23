export const UMBRAL_CENTIMOS = 3500;

export function faltaParaEnvioGratis(totalCentimos) {
  return Math.max(UMBRAL_CENTIMOS - totalCentimos, 0);
}
