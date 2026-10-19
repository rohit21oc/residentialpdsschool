import React from 'react';
import { Image } from 'react-native';

/**
 * Lucide icons exported from the Figma design, rasterized at 3x (assets/icons).
 * The PNGs are single-color with alpha, so the state color is applied via tintColor.
 */
const SOURCES = {
  bell: require('../../../assets/icons/bell.png'),
  grid: require('../../../assets/icons/grid.png'),
  clock: require('../../../assets/icons/clock.png'),
  chevron: require('../../../assets/icons/chevron.png'),
  clipboard: require('../../../assets/icons/clipboard.png'),
  notebook: require('../../../assets/icons/notebook.png'),
  users: require('../../../assets/icons/users.png'),
  calendar: require('../../../assets/icons/calendar.png'),
  house: require('../../../assets/icons/house.png'),
  user: require('../../../assets/icons/user.png'),
};

export type IconName = keyof typeof SOURCES;

interface IconProps {
  name: IconName;
  size: number;
  color: string;
}

/** Decorative: the parent control carries the accessibility label. */
export const Icon: React.FC<IconProps> = ({ name, size, color }) => (
  <Image
    source={SOURCES[name]}
    style={{ width: size, height: size, tintColor: color }}
    resizeMode="contain"
    accessible={false}
    importantForAccessibility="no"
  />
);
