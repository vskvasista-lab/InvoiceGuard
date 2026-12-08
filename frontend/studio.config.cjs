module.exports = {
      darkMode: 'class',
      theme: {
        extend: {
          fontFamily: {
            sans: ['Inter', 'system-ui', 'sans-serif'],
            mono: ['JetBrains Mono', 'monospace']
          },
          keyframes: {
            driftGrid: {
              '0%': { backgroundPosition: '0 0, 0 0, 0 0' },
              '100%': { backgroundPosition: '0 96px, 64px 0, 0 64px' }
            },
            scanlineScroll: {
              '0%': { backgroundPosition: '0 0' },
              '100%': { backgroundPosition: '0 48px' }
            },
            crosshatchShift: {
              '0%': { backgroundPosition: '0 0, 0 0' },
              '100%': { backgroundPosition: '32px 32px, -32px 32px' }
            },
            pulseAura: {
              '0%, 100%': { opacity: '0.45', transform: 'scale(1)' },
              '50%': { opacity: '0.85', transform: 'scale(1.07)' }
            },
            beamSweep: {
              '0%': { transform: 'translateX(-140%) skewX(-14deg)' },
              '100%': { transform: 'translateX(260%) skewX(-14deg)' }
            },
            drawStroke: {
              'from': { strokeDashoffset: '700' },
              'to': { strokeDashoffset: '0' }
            }
          },
          animation: {
            driftGrid: 'driftGrid 26s linear infinite',
            scanlineScroll: 'scanlineScroll 6s linear infinite',
            crosshatchShift: 'crosshatchShift 10s linear infinite',
            pulseAura: 'pulseAura 5.5s ease-in-out infinite',
            beamSweep: 'beamSweep 2.4s ease-in-out infinite',
            drawStroke: 'drawStroke 1.3s cubic-bezier(0.22, 1, 0.36, 1) forwards'
          }
        }
      }
    };
