import type { Vec3 } from '../core/math';

export const WORLD_SIZE = 160_000; // meters (-80km .. +80km)
export const WORLD_HALF = WORLD_SIZE * 0.5;
export const PLANET_RADIUS = 4_800_000; // meters (~75% Earth radius for monumental curved horizon)
export const SEA_LEVEL = 0;
export const CLOUD_SEA_ALTITUDE = 1_360;

export type MoodId = 'dawn' | 'golden' | 'clear' | 'cloudsea' | 'storm' | 'mist';

export interface ViewpointDef {
  id: string;
  order: number;
  nameVi: string;
  nameEn: string;
  descriptionVi: string;
  pos: Vec3;
  yaw: number;   // radians; 0 = North (-Z), +PI/2 = East (+X), PI = South (+Z)
  pitch: number; // radians; negative = looking down
  mood: MoodId;
  speedTier: 0 | 1 | 2 | 3;
}

export interface RegionInfo {
  nameVi: string;
  nameEn: string;
  subVi: string;
}

export const VIEWPOINTS: ViewpointDef[] = [
  {
    id: 'continent-offshore',
    order: 1,
    nameVi: 'Toàn cảnh đại lục từ ngoài khơi',
    nameEn: 'Continent Offshore Panorama',
    descriptionVi: 'Từ Thương Minh Đại Dương hướng về Đại Lục Côn Luân, dãy Long Tích xuyên tầng mây.',
    pos: [-14_500, 920, 25_500],
    yaw: 0.24,
    pitch: -0.02,
    mood: 'golden',
    speedTier: 2,
  },
  {
    id: 'ocean-skim',
    order: 2,
    nameVi: 'Phi hành sát mặt đại dương',
    nameEn: 'Low Ocean Skim',
    descriptionVi: 'Lướt sát trên những con sóng lớn ngoài khơi hướng về mũi đá Thiên Trụ.',
    pos: [-22_000, 14, 21_500],
    yaw: 0.36,
    pitch: 0.015,
    mood: 'dawn',
    speedTier: 1,
  },
  {
    id: 'sea-cliffs',
    order: 3,
    nameVi: 'Đại vách đá nhìn từ mặt biển',
    nameEn: 'Monumental Sea Cliffs',
    descriptionVi: 'Dưới chân tường địa tầng cao hơn nghìn mét dựng đứng từ mặt biển.',
    pos: [-4_800, 36, 12_800],
    yaw: -0.35,
    pitch: 0.12,
    mood: 'golden',
    speedTier: 1,
  },
  {
    id: 'coastline-high',
    order: 4,
    nameVi: 'Đường bờ biển từ độ cao lớn',
    nameEn: 'High-Altitude Coastline',
    descriptionVi: 'Bao quát vịnh biển nguyên thủy, bán đảo, cửa sông Huyền Uyên và tầng mây ven biển.',
    pos: [-2_500, 3_600, 25_000],
    yaw: 0.08,
    pitch: -0.24,
    mood: 'clear',
    speedTier: 2,
  },
  {
    id: 'ocean-waterfall',
    order: 5,
    nameVi: 'Thác nước đổ xuống đại dương',
    nameEn: 'Sky-Drop Ocean Waterfall',
    descriptionVi: 'Thiên Hà Đại Bộc đổ ba tầng từ cao nguyên Thiên Trụ thẳng xuống vịnh biển xanh ngọc.',
    pos: [-12_450, 390, 10_650],
    yaw: 0.34,
    pitch: -0.02,
    mood: 'golden',
    speedTier: 0,
  },
  {
    id: 'primordial-valley',
    order: 6,
    nameVi: 'Phi hành qua thung lũng nguyên sinh',
    nameEn: 'Primordial Forested Valley',
    descriptionVi: 'Nội địa Thương Lâm Nguyên Cốc ẩn mình giữa bốn bề sơn mạch, không còn thấy biển.',
    pos: [10_200, 680, -19_800],
    yaw: 0.32,
    pitch: -0.04,
    mood: 'mist',
    speedTier: 1,
  },
  {
    id: 'above-clouds',
    order: 7,
    nameVi: 'Đại cảnh núi non trên tầng mây',
    nameEn: 'Peaks Piercing the Cloud Sea',
    descriptionVi: 'Vượt qua biển mây để ngắm những sống núi Long Tích như sóng đá hóa thạch.',
    pos: [5_500, 2_580, -14_000],
    yaw: 0.24,
    pitch: -0.065,
    mood: 'cloudsea',
    speedTier: 2,
  },
  {
    id: 'rift-canyon',
    order: 8,
    nameVi: 'Phi hành bên trong hẻm vực',
    nameEn: 'Inside Huyền Uyên Rift Canyon',
    descriptionVi: 'Bay giữa khe nứt địa chất sâu gần cây số với vách đá khoáng vật và phù thạch.',
    pos: [10_950, 310, 5_600],
    yaw: -0.10,
    pitch: 0.05,
    mood: 'golden',
    speedTier: 1,
  },
  {
    id: 'archipelago',
    order: 9,
    nameVi: 'Quần đảo giữa đại dương bao la',
    nameEn: 'Mid-Ocean Basalt Archipelago',
    descriptionVi: 'Cổ Hải Quần Đảo với những cột đá xói mòn, vòm đá tự nhiên và đầm nước xanh ngọc.',
    pos: [-36_200, 420, 43_200],
    yaw: 0.56,
    pitch: -0.11,
    mood: 'storm',
    speedTier: 1,
  },
  {
    id: 'open-horizon',
    order: 10,
    nameVi: 'Đường chân trời biển khơi vô tận',
    nameEn: 'Endless Open Ocean Horizon',
    descriptionVi: 'Vùng viễn dương xa khuất đất liền, chỉ còn sóng cả, mây trời và đường cong địa cầu.',
    pos: [48_000, 85, 62_000],
    yaw: 2.68,
    pitch: -0.02,
    mood: 'dawn',
    speedTier: 2,
  },
  {
    id: 'abyss-underwater',
    order: 11,
    nameVi: 'Thâm hải nguyên thủy',
    nameEn: 'Primordial Ocean Abyss',
    descriptionVi: 'Lặn xuống dưới mặt nước trong xanh để chiêm ngưỡng vách đá chìm, khe vực Vô Đáy và tia sáng xuyên hải.',
    pos: [-13_980, -48, 16_080],
    yaw: -0.78,
    pitch: 0.04,
    mood: 'clear',
    speedTier: 0,
  },
];

export const WATERFALL_SITES = {
  oceanMega: {
    // 3-tier waterfall cascading into horseshoe ocean cove at (-11500, +8200)
    topX: -11_250,
    topZ: 7_420,
    topY: 820,
    bottomX: -11_520,
    bottomZ: 8_740,
    bottomY: 0,
    width: 240,
  },
  canyonEast: {
    // Plunging from eastern plateau rim into Huyền Uyên Rift Canyon
    topX: 16_380,
    topZ: -1_850,
    topY: 960,
    bottomX: 15_560,
    bottomZ: -1_520,
    bottomY: 165,
    width: 110,
  },
  valleyNorth: {
    // Alpine cascade pouring from Long Tích ridge into Thương Lâm valley headwaters
    topX: 11_800,
    topZ: -34_200,
    topY: 1_240,
    bottomX: 12_150,
    bottomZ: -32_800,
    bottomY: 465,
    width: 125,
  },
};

export function getRegionInfo(x: number, y: number, z: number): RegionInfo {
  if (y < -1.5) {
    if (x > -24_000 && x < -2_000 && z > 12_000 && z < 34_000) {
      return {
        nameVi: 'Vô Đáy Hải Câu',
        nameEn: 'Abyssal Rift Trench',
        subVi: `Độ sâu ${Math.abs(Math.round(y))} m · Thâm Hải Nguyên Thủy`,
      };
    }
    return {
      nameVi: 'Thâm Hải Thương Minh',
      nameEn: 'Submerged Primordial Shelf',
      subVi: `Độ sâu ${Math.abs(Math.round(y))} m`,
    };
  }

  const dArch = Math.hypot(x - -31_500, z - 38_500);
  if (dArch < 13_500) {
    return {
      nameVi: 'Cổ Hải Quần Đảo',
      nameEn: 'Primordial Basalt Archipelago',
      subVi: 'Cột đá xói mòn & đầm san hô cổ sơ',
    };
  }

  const dMegaFall = Math.hypot(x - -11_500, z - 8_400);
  if (dMegaFall < 3_400) {
    return {
      nameVi: 'Thiên Hà Đại Bộc',
      nameEn: 'Sky-Drop Ocean Waterfall',
      subVi: 'Thác ba tầng đổ từ cao nguyên xuống biển',
    };
  }

  const dCaldera = Math.hypot(x - 43_000, z - -27_000);
  if (dCaldera < 8_500) {
    return {
      nameVi: 'Viêm Cốc Cổ Hỏa Sơn',
      nameEn: 'Ancient Basalt Caldera',
      subVi: 'Miệng núi lửa cổ & hồ khoáng thạch',
    };
  }

  const dInlandSea = Math.hypot(x - -24_000, z - -28_000);
  if (dInlandSea < 11_000) {
    return {
      nameVi: 'Thiên Hải Nội Trì',
      nameEn: 'Inland Tectonic Sea',
      subVi: 'Biển nội địa giữa lòng chảo địa tầng',
    };
  }

  // Distance to rift canyon spine from (22000,-16000) to (9000, 10000)
  const dx = 9_000 - 22_000;
  const dz = 10_000 - -16_000;
  const t = Math.max(0, Math.min(1, ((x - 22_000) * dx + (z - -16_000) * dz) / (dx * dx + dz * dz)));
  const dCanyon = Math.hypot(x - (22_000 + dx * t), z - (-16_000 + dz * t));
  if (dCanyon < 3_600) {
    return {
      nameVi: 'Huyền Uyên Đại Hẻm Vực',
      nameEn: 'Huyền Uyên Rift Canyon',
      subVi: 'Đứt gãy địa tầng & vách đá khoáng vật',
    };
  }

  if (x > 2_000 && x < 28_000 && z > -36_000 && z < -12_000 && y < 1_750) {
    return {
      nameVi: 'Thương Lâm Nguyên Cốc',
      nameEn: 'Primordial Forested Valley',
      subVi: 'Rừng cổ sơ nội địa & sông Thương Lâm',
    };
  }

  if (x > -24_000 && x < 8_000 && z > -14_000 && z < 11_500) {
    return {
      nameVi: 'Thiên Trụ Cao Nguyên',
      nameEn: 'Sky-Pillar Basalt Plateau',
      subVi: 'Cao nguyên địa tầng & đại vách đá ven biển',
    };
  }

  if (z < -12_000 && x > -16_000 && x < 54_000) {
    return {
      nameVi: 'Long Tích Sơn Mạch',
      nameEn: 'Petrified-Wave Mountain Chain',
      subVi: y > CLOUD_SEA_ALTITUDE ? 'Trên tầng biển mây nguyên thủy' : 'Sơn mạch uốn nếp cổ sơ',
    };
  }

  if (z > 14_000 || x < -34_000 || x > 68_000) {
    return {
      nameVi: 'Thương Minh Đại Dương',
      nameEn: 'Primordial Endless Ocean',
      subVi: 'Biển cả vô tận thuở hồng hoang',
    };
  }

  return {
    nameVi: 'Đại Lục Côn Luân',
    nameEn: 'Kunlun Primordial Continent',
    subVi: 'Địa chất nguyên thủy trước thời văn minh',
  };
}
