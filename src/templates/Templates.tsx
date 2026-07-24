import React from 'react';
import { useCurrentFrame, useVideoConfig, AbsoluteFill, spring, interpolate } from 'remotion';

export interface TemplateProps {
  title?: string;
  subtitle?: string;
  description?: string;
  logo?: string;
  images?: string[];
  primaryColor?: string;
  secondaryColor?: string;
  backgroundColor?: string;
}

// 1. Saas Promo Template
export const SaaSPromo: React.FC<TemplateProps> = ({
  title = 'Empower Your Team',
  subtitle = 'The Ultimate SaaS Solution',
  description = 'Kasso AI automates workflows and drives efficiency across all departments.',
  logo = 'https://kasso.ai/logo.png',
  primaryColor = '#3b82f6',
  secondaryColor = '#60a5fa',
  backgroundColor = '#0f172a'
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const titleSpring = spring({ frame, fps, config: { damping: 12 } });
  const subtitleSpring = spring({ frame: frame - 15, fps, config: { damping: 12 } });

  return (
    <AbsoluteFill style={{ backgroundColor, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', fontFamily: 'Helvetica, Arial, sans-serif', color: 'white', padding: 50 }}>
      {logo && (
        <img
          src={logo}
          style={{
            height: 100,
            marginBottom: 40,
            transform: `scale(${spring({ frame, fps, config: { damping: 15 } })})`,
            borderRadius: '12px'
          }}
          alt="logo"
        />
      )}
      <h1 style={{ fontSize: 64, fontWeight: 'bold', color: primaryColor, marginBottom: 16, transform: `translateY(${(1 - titleSpring) * 50}px)`, opacity: titleSpring }}>
        {title}
      </h1>
      <h2 style={{ fontSize: 36, color: secondaryColor, marginBottom: 24, transform: `translateY(${(1 - subtitleSpring) * 50}px)`, opacity: subtitleSpring }}>
        {subtitle}
      </h2>
      <p style={{ fontSize: 24, maxWidth: 800, textAlign: 'center', lineHeight: 1.5, opacity: interpolate(frame, [30, 60], [0, 1], { extrapolateLeft: 'clamp' }) }}>
        {description}
      </p>
    </AbsoluteFill>
  );
};

// 2. Product Showcase
export const ProductShowcase: React.FC<TemplateProps> = ({
  title = 'Meet the Future',
  subtitle = 'Stunning Performance & Design',
  description = 'Engineered with premium materials and unparalleled speeds.',
  images = ['https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=800'],
  primaryColor = '#10b981',
  secondaryColor = '#34d399',
  backgroundColor = '#06050a'
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const imgScale = interpolate(frame, [0, 90], [1, 1.15], { extrapolateRight: 'clamp' });
  const textSpring = spring({ frame, fps, config: { damping: 12 } });

  return (
    <AbsoluteFill style={{ backgroundColor, display: 'flex', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 100, color: 'white', fontFamily: 'system-ui' }}>
      <div style={{ flex: 1.2, paddingRight: 40, transform: `translateX(${(1 - textSpring) * -100}px)`, opacity: textSpring }}>
        <h1 style={{ fontSize: 72, fontWeight: 900, color: primaryColor, marginBottom: 20 }}>{title}</h1>
        <h2 style={{ fontSize: 32, color: secondaryColor, marginBottom: 24 }}>{subtitle}</h2>
        <p style={{ fontSize: 22, lineHeight: 1.6, color: '#9ca3af' }}>{description}</p>
      </div>
      <div style={{ flex: 0.8, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
        {images && images.length > 0 && (
          <div style={{ borderRadius: 30, overflow: 'hidden', boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)', width: 450, height: 450 }}>
            <img src={images[0]} style={{ width: '100%', height: '100%', objectFit: 'cover', transform: `scale(${imgScale})` }} alt="product" />
          </div>
        )}
      </div>
    </AbsoluteFill>
  );
};

// 3. Social Media Ad
export const SocialMediaAd: React.FC<TemplateProps> = ({
  title = 'FLASH SALE!',
  subtitle = 'GET 50% OFF TODAY',
  description = 'Upgrade your digital workflows instantly. Limited time offer.',
  primaryColor = '#ef4444',
  secondaryColor = '#fca5a5',
  backgroundColor = '#fef2f2'
}) => {
  const frame = useCurrentFrame();
  const scale = interpolate(frame, [0, 15, 30], [0.8, 1.1, 1], { extrapolateRight: 'clamp' });

  return (
    <AbsoluteFill style={{ backgroundColor, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', padding: 60, fontFamily: 'Arial Black, Arial' }}>
      <div style={{ transform: `scale(${scale})`, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
        <div style={{ background: primaryColor, color: 'white', padding: '16px 40px', borderRadius: 16, fontSize: 80, fontWeight: 900, textShadow: '4px 4px 0px rgba(0,0,0,0.25)', marginBottom: 20 }}>
          {title}
        </div>
        <div style={{ fontSize: 40, color: secondaryColor === backgroundColor ? '#000000' : secondaryColor, fontWeight: 'bold', marginBottom: 24 }}>
          {subtitle}
        </div>
        <div style={{ fontSize: 24, maxWidth: 600, color: '#374151', lineHeight: 1.4, fontFamily: 'Helvetica' }}>
          {description}
        </div>
      </div>
    </AbsoluteFill>
  );
};

// 4. Startup Pitch
export const StartupPitch: React.FC<TemplateProps> = ({
  title = 'Disrupting Industries',
  subtitle = 'The Next Billion-Dollar Platform',
  description = 'Leveraging hyper-intelligent networks to eliminate transactional friction globally.',
  primaryColor = '#8b5cf6',
  secondaryColor = '#c084fc',
  backgroundColor = '#18181b'
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const slideIn = spring({ frame, fps, config: { damping: 14 } });
  const contentFade = interpolate(frame, [20, 50], [0, 1], { extrapolateRight: 'clamp' });

  return (
    <AbsoluteFill style={{ backgroundColor, padding: '80px 120px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', color: 'white', fontFamily: 'Trebuchet MS' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', opacity: contentFade }}>
        <span style={{ fontSize: 24, fontWeight: 'bold', color: primaryColor }}>KASSO AI ENGINE</span>
        <span style={{ fontSize: 18, color: '#71717a' }}>SERIES A INITIATIVE</span>
      </div>

      <div style={{ transform: `translateY(${(1 - slideIn) * 100}px)`, opacity: slideIn }}>
        <h1 style={{ fontSize: 80, fontWeight: 900, marginBottom: 16, color: primaryColor }}>{title}</h1>
        <h2 style={{ fontSize: 32, color: secondaryColor, fontWeight: 300 }}>{subtitle}</h2>
      </div>

      <div style={{ maxWidth: 800, opacity: contentFade }}>
        <p style={{ fontSize: 24, lineHeight: 1.6, color: '#d4d4d8' }}>{description}</p>
      </div>
    </AbsoluteFill>
  );
};

// 5. Explainer Video
export const ExplainerVideo: React.FC<TemplateProps> = ({
  title = 'How It Works',
  subtitle = '3 Simple Steps to Automation',
  description = 'Connect, define, and let our agents run your business workflows seamlessly.',
  primaryColor = '#06b6d4',
  secondaryColor = '#22d3ee',
  backgroundColor = '#020617'
}) => {
  const frame = useCurrentFrame();

  return (
    <AbsoluteFill style={{ backgroundColor, padding: 80, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', color: 'white', fontFamily: 'Calibri, sans-serif' }}>
      <h1 style={{ fontSize: 64, color: primaryColor, fontWeight: 'bold', marginBottom: 10, textAlign: 'center' }}>{title}</h1>
      <h2 style={{ fontSize: 32, color: secondaryColor, marginBottom: 50, textAlign: 'center' }}>{subtitle}</h2>

      <div style={{ display: 'flex', justifyContent: 'space-around', width: '100%', maxWidth: 1000 }}>
        {['1. Integrate', '2. Automate', '3. Scale'].map((step, idx) => {
          const stepSpring = spring({ frame: frame - (idx * 20), fps: 30, config: { damping: 10 } });
          return (
            <div key={idx} style={{ flex: 1, margin: '0 20px', background: '#0f172a', border: `2px solid ${primaryColor}`, padding: 30, borderRadius: 20, textAlign: 'center', transform: `scale(${stepSpring})`, opacity: stepSpring }}>
              <div style={{ fontSize: 28, fontWeight: 'bold', color: secondaryColor, marginBottom: 10 }}>{step}</div>
              {idx === 0 && <p style={{ color: '#94a3b8' }}>Connect any external MCP source instantly.</p>}
              {idx === 1 && <p style={{ color: '#94a3b8' }}>Create custom agents to parse inputs.</p>}
              {idx === 2 && <p style={{ color: '#94a3b8' }}>Generate high volumes of value seamlessly.</p>}
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

// 6. Corporate Presentation
export const CorporatePresentation: React.FC<TemplateProps> = ({
  title = 'Quarterly Overview',
  subtitle = 'Unprecedented Growth Parameters',
  description = 'We achieved an average 185% year-on-year increase in productivity efficiency across cloud providers.',
  primaryColor = '#1e3a8a',
  secondaryColor = '#2563eb',
  backgroundColor = '#f8fafc'
}) => {
  const frame = useCurrentFrame();
  const lineAnimation = interpolate(frame, [10, 40], [0, 100], { extrapolateRight: 'clamp' });

  return (
    <AbsoluteFill style={{ backgroundColor, padding: 100, color: '#0f172a', fontFamily: 'Georgia, serif', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
      <div style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', gap: 40, marginBottom: 30 }}>
        <div style={{ width: 15, height: 120, background: primaryColor }} />
        <div>
          <h1 style={{ fontSize: 64, fontWeight: 'bold', color: primaryColor, margin: 0 }}>{title}</h1>
          <h2 style={{ fontSize: 28, color: secondaryColor, margin: 0, marginTop: 8 }}>{subtitle}</h2>
        </div>
      </div>
      <div style={{ width: `${lineAnimation}%`, height: 4, background: '#cbd5e1', marginBottom: 40 }} />
      <p style={{ fontSize: 26, maxWidth: 900, lineHeight: 1.6, color: '#334155' }}>{description}</p>
    </AbsoluteFill>
  );
};

// 7. Logo Animation
export const LogoAnimation: React.FC<TemplateProps> = ({
  title = 'KASSO AI',
  logo = 'https://kasso.ai/logo.png',
  primaryColor = '#ec4899',
  backgroundColor = '#030712'
}) => {
  const frame = useCurrentFrame();
  const bounce = spring({ frame, fps: 30, config: { mass: 0.5, damping: 8, stiffness: 120 } });
  const textOpacity = interpolate(frame, [20, 45], [0, 1], { extrapolateRight: 'clamp' });

  return (
    <AbsoluteFill style={{ backgroundColor, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', color: 'white', fontFamily: 'system-ui' }}>
      {logo && (
        <img
          src={logo}
          style={{
            height: 180,
            transform: `scale(${bounce}) rotate(${interpolate(frame, [0, 40], [0, 360], { extrapolateRight: 'clamp' })}deg)`,
            marginBottom: 30,
            borderRadius: '24px'
          }}
          alt="logo"
        />
      )}
      <h1 style={{ fontSize: 72, fontWeight: 'bold', color: primaryColor, opacity: textOpacity, letterSpacing: '4px' }}>
        {title}
      </h1>
    </AbsoluteFill>
  );
};

// 8. App Demo
export const AppDemo: React.FC<TemplateProps> = ({
  title = 'Your App in Action',
  subtitle = 'Available on iOS and Android',
  description = 'Enjoy frictionless workflows and fluid layouts directly on your handheld devices.',
  images = ['https://images.unsplash.com/photo-1512941937669-90a1b58e7e9c?w=800'],
  primaryColor = '#10b981',
  secondaryColor = '#059669',
  backgroundColor = '#041d15'
}) => {
  const frame = useCurrentFrame();
  const phoneSlide = spring({ frame, fps: 30, config: { damping: 15 } });

  return (
    <AbsoluteFill style={{ backgroundColor, color: 'white', display: 'flex', flexDirection: 'row', alignItems: 'center', padding: 80, fontFamily: 'Segoe UI' }}>
      <div style={{ flex: 1.1, paddingRight: 40 }}>
        <h1 style={{ fontSize: 68, fontWeight: 800, color: primaryColor, marginBottom: 16 }}>{title}</h1>
        <h2 style={{ fontSize: 28, color: secondaryColor, marginBottom: 24 }}>{subtitle}</h2>
        <p style={{ fontSize: 22, color: '#a7f3d0', lineHeight: 1.6 }}>{description}</p>
      </div>
      <div style={{ flex: 0.9, display: 'flex', justifyContent: 'center', alignItems: 'center', transform: `translateY(${(1 - phoneSlide) * 500}px)` }}>
        {images && images.length > 0 && (
          <div style={{
            width: 340,
            height: 600,
            borderRadius: 40,
            border: '12px solid #374151',
            boxShadow: '0 25px 50px -12px rgba(0,0,0,0.8)',
            overflow: 'hidden',
            background: '#1f2937'
          }}>
            <img src={images[0]} style={{ width: '100%', height: '100%', objectFit: 'cover' }} alt="app screen" />
          </div>
        )}
      </div>
    </AbsoluteFill>
  );
};
