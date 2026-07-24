import React from 'react';
import { Composition } from 'remotion';
import {
  SaaSPromo,
  ProductShowcase,
  SocialMediaAd,
  StartupPitch,
  ExplainerVideo,
  CorporatePresentation,
  LogoAnimation,
  AppDemo,
  TemplateProps
} from '../templates/Templates.js';

const defaultProps: TemplateProps = {
  title: 'Kasso AI Engine',
  subtitle: 'Automated Remotion Video Generation',
  description: 'Standards-compliant Model Context Protocol with dynamic compositions.',
  logo: 'https://kasso.ai/logo.png',
  images: ['https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=800'],
  primaryColor: '#3b82f6',
  secondaryColor: '#60a5fa',
  backgroundColor: '#0f172a'
};

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="saas-promo"
        component={SaaSPromo}
        durationInFrames={900} // 30 seconds at 30 fps
        fps={30}
        width={1920}
        height={1080}
        defaultProps={defaultProps}
      />
      <Composition
        id="product-showcase"
        component={ProductShowcase}
        durationInFrames={900}
        fps={30}
        width={1920}
        height={1080}
        defaultProps={defaultProps}
      />
      <Composition
        id="social-media-ad"
        component={SocialMediaAd}
        durationInFrames={900}
        fps={30}
        width={1920}
        height={1080}
        defaultProps={defaultProps}
      />
      <Composition
        id="startup-pitch"
        component={StartupPitch}
        durationInFrames={900}
        fps={30}
        width={1920}
        height={1080}
        defaultProps={defaultProps}
      />
      <Composition
        id="explainer-video"
        component={ExplainerVideo}
        durationInFrames={900}
        fps={30}
        width={1920}
        height={1080}
        defaultProps={defaultProps}
      />
      <Composition
        id="corporate-presentation"
        component={CorporatePresentation}
        durationInFrames={900}
        fps={30}
        width={1920}
        height={1080}
        defaultProps={defaultProps}
      />
      <Composition
        id="logo-animation"
        component={LogoAnimation}
        durationInFrames={900}
        fps={30}
        width={1920}
        height={1080}
        defaultProps={defaultProps}
      />
      <Composition
        id="app-demo"
        component={AppDemo}
        durationInFrames={900}
        fps={30}
        width={1920}
        height={1080}
        defaultProps={defaultProps}
      />
    </>
  );
};

export default RemotionRoot;
