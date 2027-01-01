import type { ComponentPropsWithoutRef, CSSProperties, ForwardRefExoticComponent, ReactNode, RefAttributes, RefObject } from 'react';

export interface GlassSurfaceProps extends Omit<ComponentPropsWithoutRef<'div'>, 'children' | 'style'> {
  children?: ReactNode;
  width?: number | string;
  height?: number | string;
  borderRadius?: number;
  shape?: string;
  backdrop?: RefObject<HTMLElement | null>;
  refraction?: number;
  depth?: number;
  zoom?: number;
  dispersion?: number;
  frost?: number;
  tint?: string;
  tintOpacity?: number;
  cutout?: boolean;
  bare?: boolean;
  saturation?: number;
  brightness?: number;
  shine?: number;
  lightAngle?: number;
  shadow?: number;
  elasticity?: number;
  interactive?: boolean;
  followPointer?: boolean;
  adaptive?: boolean;
  intro?: boolean;
  introDelay?: number;
  showFps?: boolean;
  className?: string;
  style?: CSSProperties;
}

export interface GlassGroupProps extends Omit<ComponentPropsWithoutRef<'div'>, 'children'> {
  children?: ReactNode;
  backdrop?: RefObject<HTMLElement | null>;
  merge?: number;
  refraction?: number;
  depth?: number;
  zoom?: number;
  dispersion?: number;
  frost?: number;
  saturation?: number;
  brightness?: number;
  shine?: number;
  lightAngle?: number;
  shadow?: number;
  followPointer?: boolean;
  showFps?: boolean;
  className?: string;
}

export interface GlassLensProps {
  children?: ReactNode;
  control?: 'tabs' | 'segments' | 'slider' | 'switch';
  value?: number;
  width?: number;
  height?: number;
  inset?: number;
  tint?: string;
  vibrant?: boolean;
  onChange?: (value: number) => void;
}

declare const GlassSurface: ForwardRefExoticComponent<GlassSurfaceProps & RefAttributes<HTMLDivElement>>;
export declare const GlassGroup: ForwardRefExoticComponent<GlassGroupProps & RefAttributes<HTMLDivElement>>;
export declare function GlassLens(props: GlassLensProps): JSX.Element;

export default GlassSurface;
