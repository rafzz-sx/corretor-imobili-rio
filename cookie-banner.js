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
                bottom: max(1rem, env(safe-area-inset-bottom, 0px));
                left: max(1rem, env(safe-area-inset-left, 0px));
                right: auto;
                max-width: min(560px, calc(100vw - 6.2rem));
                background: rgba(16, 21, 31, 0.96);
                backdrop-filter: blur(14px);
                -webkit-backdrop-filter: blur(14px);
                border: 1px solid rgba(200, 169, 110, 0.3);
                border-radius: 16px;
                padding: 0.95rem 1.15rem;
                box-shadow: 0 14px 36px rgba(0, 0, 0, 0.58);
                z-index: 980;
                display: flex;
                align-items: center;
                gap: 1rem;
                font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
                color: #cfd5e0;
                opacity: 0;
                transform: translateY(16px);
                transition: opacity 0.28s ease, transform 0.28s cubic-bezier(0.22, 1, 0.36, 1);
                box-sizing: border-box;
            }
            #lb-privacy-banner.active {
                opacity: 1;
                transform: translateY(0);
            }
            .lb-pb-text {
                font-size: 0.78rem;
                line-height: 1.5;
                flex: 1;
                min-width: 0;
            }
            .lb-pb-text strong {
                color: #f8fafc;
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
                gap: 0.5rem;
                flex-shrink: 0;
            }
            .lb-pb-accept {
                background: linear-gradient(135deg, #c8a96e, #a8874b);
                color: #0a0d12;
                border: none;
                border-radius: 999px;
                padding: 0.55rem 1.1rem;
                font-size: 0.78rem;
                font-weight: 700;
                cursor: pointer;
                font-family: inherit;
                white-space: nowrap;
                transition: transform 0.15s ease, box-shadow 0.2s ease, background 0.2s ease;
                box-shadow: 0 4px 14px rgba(200, 169, 110, 0.28);
            }
            .lb-pb-accept:hover {
                transform: translateY(-1px);
                box-shadow: 0 6px 18px rgba(200, 169, 110, 0.42);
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
                    bottom: calc(5.1rem + env(safe-area-inset-bottom, 0px));
                    flex-direction: column;
                    align-items: stretch;
                    gap: 0.7rem;
                    padding: 0.85rem 1rem;
                }
                .lb-pb-actions {
                    justify-content: flex-end;
                }
                .lb-pb-accept {
                    width: 100%;
                    padding: 0.65rem 1rem;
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
                <strong>Privacidade &amp; Cookies:</strong> Usamos armazenamento local no navegador para salvar seus imóveis favoritos, lembrar filtros de busca e aprimorar sua experiência, em conformidade com a LGPD. Consulte nossa
                <a href="privacidade.html">Política de Privacidade</a> e <a href="termos.html">Termos de Uso</a>.
            </div>
            <div class="lb-pb-actions">
                <button type="button" class="lb-pb-accept" id="_lb-privacy-accept-btn">Entendi</button>
            </div>
        `;

        document.body.appendChild(banner);

        requestAnimationFrame(() => {
            requestAnimationFrame(() => banner.classList.add('active'));
        });

        const acceptBtn = document.getElementById('_lb-privacy-accept-btn');
        if (acceptBtn) {
            acceptBtn.addEventListener('click', function () {
                setConsentGiven();
                banner.classList.remove('active');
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
