import { vec3Norm, type Vec3 } from '../core/math';
import type { MoodId } from '../world/worldConfig';

export interface AtmosphereMood {
  id: MoodId;
  nameVi: string;
  nameEn: string;
  sunAzimuthDeg: number;
  sunElevationDeg: number;
  sunColor: Vec3;
  sunIntensity: number;
  skyZenithColor: Vec3;
  skyHorizonColor: Vec3;
  groundAmbientColor: Vec3;
  cloudTint: Vec3;
  cloudCoverage: number;      // 0..1
  cloudDensity: number;
  cloudAltitude: number;      // meters
  cloudThickness: number;
  cloudSeaDensity: number;    // 0..1 (lowland sea of clouds around 1220m)
  cloudSeaAltitude: number;
  fogDensity: number;         // aerial perspective scale
  seaFogDensity: number;      // sea mist layer
  waveScale: number;          // 0.6 (calm) .. 1.8 (storm)
  windDir: [number, number];
  windSpeed: number;
  exposure: number;
}

export const MOODS: Record<MoodId, AtmosphereMood> = {
  dawn: {
    id: 'dawn',
    nameVi: 'Bình Minh Trên Đại Dương',
    nameEn: 'Primordial Ocean Dawn',
    sunAzimuthDeg: 142,
    sunElevationDeg: 9.5,
    sunColor: [1.0, 0.58, 0.30],
    sunIntensity: 5.8,
    skyZenithColor: [0.05, 0.14, 0.36],
    skyHorizonColor: [0.88, 0.54, 0.35],
    groundAmbientColor: [0.11, 0.13, 0.19],
    cloudTint: [1.0, 0.72, 0.56],
    cloudCoverage: 0.42,
    cloudDensity: 0.78,
    cloudAltitude: 4400,
    cloudThickness: 1200,
    cloudSeaDensity: 0.12,
    cloudSeaAltitude: 1180,
    fogDensity: 0.0000085,
    seaFogDensity: 0.16,
    waveScale: 1.05,
    windDir: [0.82, -0.57],
    windSpeed: 12,
    exposure: 1.06,
  },
  golden: {
    id: 'golden',
    nameVi: 'Ánh Vàng Xuyên Núi',
    nameEn: 'Golden Light Through Peaks',
    sunAzimuthDeg: -56,
    sunElevationDeg: 21.0,
    sunColor: [1.0, 0.80, 0.52],
    sunIntensity: 6.8,
    skyZenithColor: [0.06, 0.22, 0.54],
    skyHorizonColor: [0.84, 0.68, 0.52],
    groundAmbientColor: [0.15, 0.14, 0.13],
    cloudTint: [1.0, 0.90, 0.76],
    cloudCoverage: 0.42,
    cloudDensity: 0.82,
    cloudAltitude: 4600,
    cloudThickness: 1350,
    cloudSeaDensity: 0.14,
    cloudSeaAltitude: 1240,
    fogDensity: 0.0000068,
    seaFogDensity: 0.12,
    waveScale: 0.96,
    windDir: [0.76, 0.65],
    windSpeed: 11,
    exposure: 1.02,
  },
  clear: {
    id: 'clear',
    nameVi: 'Thiên Quang Trong Trẻo',
    nameEn: 'Crystal Primordial Day',
    sunAzimuthDeg: 35,
    sunElevationDeg: 44.0,
    sunColor: [1.0, 0.96, 0.89],
    sunIntensity: 7.5,
    skyZenithColor: [0.07, 0.27, 0.68],
    skyHorizonColor: [0.54, 0.74, 0.92],
    groundAmbientColor: [0.19, 0.21, 0.20],
    cloudTint: [1.0, 0.99, 0.97],
    cloudCoverage: 0.34,
    cloudDensity: 0.72,
    cloudAltitude: 5000,
    cloudThickness: 1100,
    cloudSeaDensity: 0.08,
    cloudSeaAltitude: 1450,
    fogDensity: 0.0000052,
    seaFogDensity: 0.08,
    waveScale: 0.90,
    windDir: [0.68, -0.73],
    windSpeed: 9,
    exposure: 0.98,
  },
  cloudsea: {
    id: 'cloudsea',
    nameVi: 'Biển Mây Vờn Đỉnh',
    nameEn: 'Vast Cloud Sea',
    sunAzimuthDeg: -38,
    sunElevationDeg: 22.0,
    sunColor: [1.0, 0.84, 0.62],
    sunIntensity: 6.8,
    skyZenithColor: [0.07, 0.20, 0.48],
    skyHorizonColor: [0.80, 0.74, 0.66],
    groundAmbientColor: [0.20, 0.21, 0.24],
    cloudTint: [0.99, 0.96, 0.92],
    cloudCoverage: 0.50,
    cloudDensity: 0.88,
    cloudAltitude: 4800,
    cloudThickness: 1350,
    cloudSeaDensity: 0.95,
    cloudSeaAltitude: 1620,
    fogDensity: 0.0000060,
    seaFogDensity: 0.20,
    waveScale: 0.85,
    windDir: [0.92, 0.39],
    windSpeed: 10,
    exposure: 1.00,
  },
  storm: {
    id: 'storm',
    nameVi: 'Giông Bão Ngoài Khơi',
    nameEn: 'Offshore Tempest',
    sunAzimuthDeg: 28,
    sunElevationDeg: 15.0,
    sunColor: [0.86, 0.89, 0.97],
    sunIntensity: 4.1,
    skyZenithColor: [0.04, 0.07, 0.13],
    skyHorizonColor: [0.24, 0.32, 0.42],
    groundAmbientColor: [0.09, 0.12, 0.15],
    cloudTint: [0.48, 0.55, 0.64],
    cloudCoverage: 0.76,
    cloudDensity: 1.25,
    cloudAltitude: 2900,
    cloudThickness: 1800,
    cloudSeaDensity: 0.32,
    cloudSeaAltitude: 980,
    fogDensity: 0.000014,
    seaFogDensity: 0.34,
    waveScale: 1.65,
    windDir: [-0.74, -0.67],
    windSpeed: 24,
    exposure: 1.12,
  },
  mist: {
    id: 'mist',
    nameVi: 'Sương Sâu Huyền Cốc',
    nameEn: 'Deep Primordial Mist',
    sunAzimuthDeg: 62,
    sunElevationDeg: 26.0,
    sunColor: [0.98, 0.92, 0.78],
    sunIntensity: 5.5,
    skyZenithColor: [0.09, 0.22, 0.38],
    skyHorizonColor: [0.58, 0.68, 0.72],
    groundAmbientColor: [0.16, 0.19, 0.19],
    cloudTint: [0.92, 0.95, 0.94],
    cloudCoverage: 0.52,
    cloudDensity: 0.86,
    cloudAltitude: 4100,
    cloudThickness: 1400,
    cloudSeaDensity: 0.38,
    cloudSeaAltitude: 1080,
    fogDensity: 0.000013,
    seaFogDensity: 0.36,
    waveScale: 0.74,
    windDir: [0.45, -0.89],
    windSpeed: 7,
    exposure: 1.04,
  },
};

export const MOOD_ORDER: MoodId[] = ['golden', 'dawn', 'clear', 'cloudsea', 'storm', 'mist'];

export function computeSunDir(mood: AtmosphereMood): Vec3 {
  const az = (mood.sunAzimuthDeg * Math.PI) / 180;
  const el = (mood.sunElevationDeg * Math.PI) / 180;
  const ce = Math.cos(el);
  return vec3Norm([Math.sin(az) * ce, Math.sin(el), -Math.cos(az) * ce]);
}
