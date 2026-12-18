export interface RacerAvatarOption {
  id: string;
  name: string;
  image: string;
  accent: string;
}

export const RACER_AVATARS: RacerAvatarOption[] = [
  { id: 'racer-01', name: 'Apex Helmet', image: '/avatars/racer-01.jpg', accent: '#EF4444' },
  { id: 'racer-02', name: 'Street Drifter', image: '/avatars/racer-02.jpg', accent: '#06B6D4' },
  { id: 'racer-03', name: 'Turbo Wolf', image: '/avatars/racer-03.jpg', accent: '#3B82F6' },
  { id: 'racer-04', name: 'Nitro Turbo', image: '/avatars/racer-04.jpg', accent: '#F97316' },
  { id: 'racer-05', name: 'F1 Wheel', image: '/avatars/racer-05.svg', accent: '#38BDF8' },
  { id: 'racer-06', name: 'Boost Gauge', image: '/avatars/racer-06.svg', accent: '#F59E0B' },
  { id: 'racer-07', name: 'GP Trophy', image: '/avatars/racer-07.svg', accent: '#EAB308' },
  { id: 'racer-08', name: 'NOS Tank', image: '/avatars/racer-08.svg', accent: '#0EA5E9' },
  { id: 'racer-09', name: 'Cyber Mech', image: '/avatars/racer-09.svg', accent: '#EC4899' },
  { id: 'racer-10', name: 'Hyper GT', image: '/avatars/racer-10.svg', accent: '#FB7185' },
];

export const DEFAULT_RACER_AVATAR = RACER_AVATARS[0].image;

const LEGACY_MAP: Record<string, string> = {
  '🏎️': '/avatars/racer-01.jpg',
  '🚀': '/avatars/racer-04.jpg',
  '⚡': '/avatars/racer-02.jpg',
  '🔥': '/avatars/racer-08.svg',
  '🏆': '/avatars/racer-07.svg',
  '🛸': '/avatars/racer-09.svg',
  '👾': '/avatars/racer-03.jpg',
  '👑': '/avatars/racer-10.svg',
  '/avatars/racer-05.jpg': '/avatars/racer-05.svg',
  '/avatars/racer-06.jpg': '/avatars/racer-06.svg',
  '/avatars/racer-07.jpg': '/avatars/racer-07.svg',
  '/avatars/racer-08.jpg': '/avatars/racer-08.svg',
  '/avatars/racer-09.jpg': '/avatars/racer-09.svg',
  '/avatars/racer-10.jpg': '/avatars/racer-10.svg',
};

export function resolveAvatarSrc(avatar?: string): string {
  if (!avatar) return DEFAULT_RACER_AVATAR;
  if (LEGACY_MAP[avatar]) {
    return LEGACY_MAP[avatar];
  }
  if (avatar.startsWith('/avatars/') || avatar.startsWith('http') || avatar.startsWith('data:')) {
    return avatar;
  }
  const byId = RACER_AVATARS.find((a) => a.id === avatar);
  return byId ? byId.image : DEFAULT_RACER_AVATAR;
}

const AI_RACER_AVATAR_MAP: Record<string, string> = {
  rex: '/avatars/racer-03.jpg',
  vega: '/avatars/racer-09.svg',
  bolt: '/avatars/racer-08.svg',
  nova: '/avatars/racer-06.svg',
};

export function getAIRacerAvatar(name: string): string {
  return AI_RACER_AVATAR_MAP[name.trim().toLowerCase()] || '/avatars/racer-09.svg';
}
