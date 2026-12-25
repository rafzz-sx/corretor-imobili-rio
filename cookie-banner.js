// ============================================================
//  BANNER DISCRETO DE PRIVACIDADE & COOKIES (LGPD)
//  Leandro Bomfim Imóveis (CRECI-RJ 97315)
//  Não bloqueia a navegação — salvo em localStorage ao aceitar
// ============================================================

(function () {
    'use strict';

    const CONSENT_KEY = '_lb_lgpd_consent';
    const CONSENT_DATE_KEY = '_lb_lgpd_consent_date';

    function isConsentGiven() {
        try {
            return localStorage.getItem(CONSENT_KEY) === 'true';
        } catch (e) {
            return false;
        }
    }

    function setConsentGiven() {
        try {
            localStorage.setItem(CONSENT_KEY, 'true');
            localStorage.setItem(CONSENT_DATE_KEY, new Date().toISOString());
        } catch (e) { }
    }

    function initPrivacyBanner() {
        if (isConsentGiven()) return;

        const path = (window.location.pathname || '').toLowerCase();
        if (path.includes('admin') || (document.body && document.body.classList.contains('admin-page'))) {
            return;
        }
        if (document.getElementById('lb-privacy-banner')) return;

        if (!document.getElementById('_lb-privacy-banner-styles')) {
            const style = document.createElement('style');
            style.id = '_lb-privacy-banner-styles';
            style.textContent = `
            #lb-privacy-banner {
                position: fixed;
                bottom: max(0.9rem, env(safe-area-inset-bottom, 0px));
                left: max(0.9rem, env(safe-area-inset-left, 0px));
                right: auto;
                max-width: min(410px, calc(100vw - 5.8rem));
                background: rgba(14, 19, 28, 0.94);
                backdrop-filter: blur(12px);
                -webkit-backdrop-filter: blur(12px);
                border: 1px solid rgba(200, 169, 110, 0.26);
                border-radius: 13px;
                padding: 0.65rem 0.9rem;
                box-shadow: 0 10px 28px rgba(0, 0, 0, 0.5);
                z-index: 970;
                display: flex;
                align-items: center;
                gap: 0.75rem;
                font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
                color: #b8c2d1;
                opacity: 0;
                transform: translateY(14px);
                transition: opacity 0.24s ease, transform 0.24s cubic-bezier(0.22, 1, 0.36, 1);
                box-sizing: border-box;
            }
            #lb-privacy-banner.active {
                opacity: 1;
                transform: translateY(0);
            }
            .lb-pb-text {
                font-size: 0.72rem;
                line-height: 1.42;
                flex: 1;
                min-width: 0;
            }
            .lb-pb-text strong {
                color: #f5f2eb;
                font-weight: 600;
            }
            .lb-pb-text a {
                color: #e2cfa4;
                text-decoration: underline;
                text-underline-offset: 2px;
                font-weight: 600;
            }
            .lb-pb-text a:hover {
                color: #f5f2eb;
            }
            .lb-pb-actions {
                display: flex;
                align-items: center;
                gap: 0.4rem;
                flex-shrink: 0;
            }
            .lb-pb-accept {
                background: linear-gradient(135deg, #c8a96e, #a8874b);
                color: #0a0d12;
                border: none;
                border-radius: 999px;
                padding: 0.42rem 0.9rem;
                font-size: 0.73rem;
                font-weight: 700;
                cursor: pointer;
                font-family: inherit;
                white-space: nowrap;
                transition: transform 0.15s ease, box-shadow 0.2s ease, background 0.2s ease;
                box-shadow: 0 3px 10px rgba(200, 169, 110, 0.26);
            }
            .lb-pb-accept:hover {
                transform: translateY(-1px);
                box-shadow: 0 5px 14px rgba(200, 169, 110, 0.4);
            }
            body.modal-open #lb-privacy-banner,
            body.quiz-modal-open #lb-privacy-banner {
                opacity: 0;
                pointer-events: none;
            }
            @media (max-width: 680px) {
                #lb-privacy-banner {
                    left: 0.75rem;
                    right: 0.75rem;
                    max-width: none;
                    bottom: max(0.75rem, env(safe-area-inset-bottom, 0px));
                    flex-direction: row;
                    align-items: center;
                    gap: 0.75rem;
                    padding: 0.68rem 0.85rem;
                    z-index: 995;
                }
                .lb-pb-text {
                    font-size: 0.73rem;
                    line-height: 1.38;
                }
                .lb-pb-accept {
                    padding: 0.44rem 0.9rem;
                    font-size: 0.73rem;
                }
            }
            `;
            document.head.appendChild(style);
        }

        const banner = document.createElement('aside');
        banner.id = 'lb-privacy-banner';
        banner.setAttribute('role', 'region');
        banner.setAttribute('aria-label', 'Aviso de privacidade e armazenamento local');

        banner.innerHTML = `
            <div class="lb-pb-text">
                <strong>Privacidade:</strong> Salvamos filtros e favoritos localmente (<a href="privacidade.html">LGPD</a> · <a href="termos.html">Termos</a>).
            </div>
            <div class="lb-pb-actions">
                <button type="button" class="lb-pb-accept" id="_lb-privacy-accept-btn">OK</button>
            </div>
        `;

        document.body.appendChild(banner);
        document.body.classList.add('lb-privacy-open');

        requestAnimationFrame(() => {
            requestAnimationFrame(() => banner.classList.add('active'));
        });

        const acceptBtn = document.getElementById('_lb-privacy-accept-btn');
        if (acceptBtn) {
            acceptBtn.addEventListener('click', function () {
                setConsentGiven();
                banner.classList.remove('active');
                document.body.classList.remove('lb-privacy-open');
                setTimeout(() => {
                    if (banner.parentNode) banner.parentNode.removeChild(banner);
                }, 300);
            });
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initPrivacyBanner);
    } else {
        setTimeout(initPrivacyBanner, 80);
    }
})();
