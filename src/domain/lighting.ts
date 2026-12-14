export const museumLighting = {
  exposure: 0.78,
  lightMapScale: 0.92,
  environmentIntensity: 0.65,
  background: '#1e211f',
  blinds: {
    emissive: '#c4d6de',
    emissiveIntensity: 1.15,
  },
  roomKeyLight: {
    position: [0.6, 3.1, 1.5] as const,
    target: [-1.6, 1.4, -3.5] as const,
    color: '#e6f0f8',
    intensity: 0.55,
  },
  excludedFill: {
    ambient: {
      color: '#eef2f5',
      intensity: 1.35,
    },
    directional: {
      position: [0.8, 3.0, 0.5] as const,
      color: '#f7f9fc',
      intensity: 1.65,
    },
  },
} as const;
