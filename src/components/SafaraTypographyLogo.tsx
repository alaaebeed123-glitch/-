import React from 'react';

interface SafaraLogoProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  taglineText?: string;
  showBadge?: boolean;
  interactive?: boolean;
  instanceId?: string;
}

const FathaMark: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    className={`haqq-mark haqq-mark-fatha ${className}`.trim()}
    viewBox="0 0 34 14"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <path
      d="M 5.6 10.3 L 28.4 3.7"
      stroke="#F59E0B"
      strokeWidth="7.0"
      strokeLinecap="round"
    />
  </svg>
);

const ShaddaFathaMark: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    className={`haqq-mark haqq-mark-shadda ${className}`.trim()}
    viewBox="0 0 42 34"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <path
      d="M 4.5 14.8 L 36.6 5.0"
      stroke="#F59E0B"
      strokeWidth="6.2"
      strokeLinecap="round"
    />
    <path
      fill="#F59E0B"
      d="M 13.7 19.0
         C 15.6 18.6, 17.3 19.8, 17.6 21.8
         L 17.9 23.6
         C 18.0 24.4, 18.9 24.5, 19.6 23.8
         L 21.0 22.3
         C 21.8 21.4, 22.2 20.1, 22.6 18.8
         C 23.2 17.1, 24.7 16.3, 26.5 16.8
         C 28.0 17.2, 28.6 18.6, 28.6 20.3
         C 28.6 21.2, 29.5 21.4, 30.3 20.8
         L 31.6 19.7
         C 32.4 19.0, 32.6 17.9, 32.5 16.5
         C 32.4 14.5, 33.7 13.0, 35.7 13.0
         C 37.6 13.0, 38.9 14.6, 38.8 16.9
         C 38.6 22.5, 35.9 27.6, 31.5 28.9
         C 28.6 29.8, 26.3 28.9, 25.0 26.8
         C 23.9 29.8, 21.3 31.9, 17.7 32.1
         C 12.8 32.3, 10.0 28.4, 10.2 23.0
         C 10.3 20.7, 11.7 19.4, 13.7 19.0 Z"
    />
  </svg>
);

/**
 * SafaraLogo - شعار منصة "حَقَّ تِلَاوَتِهِ" الرسمي
 * (أيقونة المصحف المفتوح البيضاء + خط Zain 800 الأبيض + تشكيل ذهبي #F59E0B)
 */
export const SafaraLogo: React.FC<SafaraLogoProps> = ({
  className = '',
  size = 'md',
  showTagline = false,
  taglineText = 'الَّذِينَ آتَيْنَاهُمُ الْكِتَابَ يَتْلُونَهُ حَقَّ تِلَاوَتِهِ',
  showBadge = false,
  interactive = true,
  instanceId = 'safara-header-brand-logo',
}) => {
  return (
    <div
      className={`safara-brand-container haqq-brand-container size-${size} ${interactive ? 'is-interactive' : ''} ${className}`}
      id={instanceId}
      title="منصة حَقَّ تِلَاوَتِهِ التعليمية"
      dir="rtl"
    >
      <div className="safara-brand-column">
        <div className="safara-brand-inner haqq-tilawat-lockup">
          <svg
            className="haqq-tilawat-book"
            viewBox="0 0 96 60"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <path
              d="M 48 11 C 33 3, 17 5, 7 11 C 4.5 12.5, 4 15.2, 4 18.5 L 4 49.5 C 4 52.8, 6.5 55, 9.5 53.5 C 19.5 48.5, 33 47, 48 52 C 63 47, 76.5 48.5, 86.5 53.5 C 89.5 55, 92 52.8, 92 49.5 L 92 18.5 C 92 15.2, 91.5 12.5, 89 11 C 79 5, 63 3, 48 11 Z"
              stroke="#FFFFFF"
              strokeWidth="5.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="rgba(255, 255, 255, 0.05)"
            />
            <path
              d="M 48 11 L 48 52"
              stroke="#FFFFFF"
              strokeWidth="4.4"
              strokeLinecap="round"
            />
          </svg>

          <span className="haqq-tilawat-words" aria-label="حَقَّ تِلَاوَتِهِ">
            <span className="haqq-tilawat-word is-haqq">
              حق
              <FathaMark className="is-haqq-ha" />
              <ShaddaFathaMark className="is-haqq-qaf" />
            </span>
            <span className="haqq-tilawat-word is-tilawat">
              تلاوته
              <FathaMark className="is-tilawat-ta1" />
              <FathaMark className="is-tilawat-waw" />
              <FathaMark className="is-tilawat-ha" />
            </span>
          </span>

          {/* Optional Verified Quality Badge */}
          {showBadge && (
            <span className="safara-brand-badge" title="الإصدار الرسمي المعتمد">
              الْمُعْتَمَدَة
            </span>
          )}
        </div>

        {/* Sub-brand Tagline (if enabled) */}
        {showTagline && (
          <div className="safara-brand-tagline" aria-hidden="true">
            <span className="tagline-bullet">✦</span>
            <span className="tagline-text">{taglineText}</span>
            <span className="tagline-bullet">✦</span>
          </div>
        )}
      </div>
    </div>
  );
};

export const SafaraTypographyLogo = SafaraLogo;
export const TalaqaTypographyLogo = SafaraLogo;
export default SafaraLogo;
