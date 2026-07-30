import type { BrandKey } from '@barberos/shared';
import { Image, type ImageStyle, type StyleProp } from 'react-native';

const logoSourceByBrand: Record<BrandKey, number> = {
  turnogestor: require('../../assets/brand/turnogestor/logo-horizontal.png'),
  turnosalon: require('../../assets/brand/turnosalon/logo-horizontal.png'),
  turnoconsulta: require('../../assets/brand/turnoconsulta/logo-horizontal.png'),
};

export function MobileBrandLogo({
  brandKey,
  width = 184,
  style,
}: {
  brandKey: BrandKey;
  width?: number;
  style?: StyleProp<ImageStyle>;
}) {
  return (
    <Image
      accessibilityLabel={brandKey === 'turnosalon' ? 'TurnoSalón' : brandKey === 'turnoconsulta' ? 'TurnoConsulta' : 'TurnoGestor'}
      resizeMode="contain"
      source={logoSourceByBrand[brandKey]}
      style={[{ width, height: Math.round(width * 0.28) }, style]}
    />
  );
}