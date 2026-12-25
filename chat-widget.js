// ============================================================
//  CONCIERGE WHATSAPP FLUTUANTE — Leandro Bomfim Imóveis
//  Canto inferior direito · Painel rápido interativo de 1 clique
// ============================================================

(function () {
    'use strict';

    if (window._lbWaWidgetLoaded) return;
    window._lbWaWidgetLoaded = true;

    function getWaHref(customText) {
        if (window.LBHelpers && typeof window.LBHelpers.buildWhatsAppUrl === 'function') {
            return window.LBHelpers.buildWhatsAppUrl(customText);
        }
        const num = (window.SITE_CONFIG && window.SITE_CONFIG.whatsappNumber) || '5521981424469';
        const txt = customText || 'Olá Leandro! Gostaria de falar sobre imóveis de alto padrão no Rio de Janeiro.';
        return `https://wa.me/${num}?text=${encodeURIComponent(txt)}`;
    }

    function createWidget() {
        if (document.body && document.body.classList.contains('admin-page')) return;
        if (document.getElementById('lb-contact-dock')) return;

        document.querySelectorAll('a.whatsapp-float').forEach((el) => el.remove());

        if (!document.getElementById('_lb-wa-styles')) {
            const style = document.createElement('style');
            style.id = '_lb-wa-styles';
            style.textContent = `
            #lb-contact-dock {
                position: fixed;
                bottom: max(1.25rem, env(safe-area-inset-bottom, 0px));
                right: max(1.25rem, env(safe-area-inset-right, 0px));
                z-index: 990;
                display: flex;
                flex-direction: column;
                align-items: flex-end;
                gap: 0.65rem;
                box-sizing: border-box;
                font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
            }

            /* ── Painel Concierge interativo ── */
            #lb-concierge-panel {
                width: min(336px, calc(100vw - 2rem));
                background: #10151f;
                border: 1px solid rgba(200, 169, 110, 0.34);
                border-radius: 18px;
                box-shadow: 0 24px 60px rgba(0, 0, 0, 0.65);
                overflow: hidden;
                display: none;
                transform-origin: bottom right;
                animation: lb-panelPop 0.22s cubic-bezier(0.22, 1, 0.36, 1) both;
            }
            #lb-concierge-panel.open {
                display: block;
            }
            @keyframes lb-panelPop {
                from { opacity: 0; transform: translateY(10px) scale(0.96); }
                to { opacity: 1; transform: translateY(0) scale(1); }
            }

            .lb-cp-header {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 0.75rem;
                padding: 0.95rem 1.05rem;
                background: linear-gradient(145deg, #161d2b, #10151f);
                border-bottom: 1px solid rgba(245, 242, 235, 0.08);
            }
            .lb-cp-identity {
                display: flex;
                align-items: center;
                gap: 0.65rem;
            }
            .lb-cp-avatar {
                width: 38px;
                height: 38px;
                border-radius: 10px;
                background: linear-gradient(135deg, #222938, #111621);
                border: 1px solid rgba(200, 169, 110, 0.45);
                color: #e2cfa4;
                font-family: 'Cormorant Garamond', Georgia, serif;
                font-weight: 700;
                font-size: 1rem;
                display: flex;
                align-items: center;
                justify-content: center;
                flex-shrink: 0;
            }
            .lb-cp-name {
                font-size: 0.88rem;
                font-weight: 700;
                color: #f5f2eb;
                line-height: 1.2;
            }
            .lb-cp-status {
                font-size: 0.72rem;
                color: #9ba5b4;
                display: flex;
                align-items: center;
                gap: 0.35rem;
                margin-top: 0.12rem;
            }
            .lb-cp-dot {
                width: 7px;
                height: 7px;
                border-radius: 50%;
                background: #22c55e;
                box-shadow: 0 0 8px #22c55e;
            }
            .lb-cp-close {
                background: transparent;
                border: none;
                color: #9ba5b4;
                width: 30px;
                height: 30px;
                border-radius: 50%;
                cursor: pointer;
                display: flex;
                align-items: center;
                justify-content: center;
                font-size: 0.9rem;
                transition: background 0.18s, color 0.18s;
            }
            .lb-cp-close:hover {
                background: rgba(255, 255, 255, 0.08);
                color: #fff;
            }

            .lb-cp-body {
                padding: 0.95rem 1rem 1rem;
                display: flex;
                flex-direction: column;
                gap: 0.65rem;
            }
            .lb-cp-greeting {
                background: rgba(245, 242, 235, 0.04);
                border: 1px solid rgba(245, 242, 235, 0.07);
                border-radius: 12px 12px 12px 4px;
                padding: 0.7rem 0.85rem;
                font-size: 0.8rem;
                line-height: 1.5;
                color: #d6dde8;
            }
            .lb-cp-quick-list {
                display: flex;
                flex-direction: column;
                gap: 0.42rem;
            }
            .lb-cp-quick-btn {
                text-align: left;
                padding: 0.56rem 0.8rem;
                border-radius: 10px;
                background: rgba(200, 169, 110, 0.07);
                border: 1px solid rgba(200, 169, 110, 0.24);
                color: #f5f2eb;
                font-size: 0.78rem;
                font-weight: 600;
                cursor: pointer;
                font-family: inherit;
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 0.5rem;
                transition: background 0.16s, border-color 0.16s;
            }
            .lb-cp-quick-btn:hover {
                background: rgba(200, 169, 110, 0.16);
                border-color: #c8a96e;
            }
            .lb-cp-quick-btn i {
                color: #25d366;
                font-size: 0.82rem;
            }

            .lb-cp-form {
                display: flex;
                gap: 0.45rem;
                margin-top: 0.2rem;
            }
            .lb-cp-input {
                flex: 1;
                min-width: 0;
                padding: 0.62rem 0.8rem;
                border-radius: 10px;
                background: #0a0d12;
                border: 1px solid rgba(245, 242, 235, 0.14);
                color: #f5f2eb;
                font-size: 0.82rem;
                font-family: inherit;
                outline: none;
            }
            .lb-cp-input:focus {
                border-color: #c8a96e;
            }
            .lb-cp-send {
                padding: 0 0.9rem;
                border-radius: 10px;
                border: none;
                background: linear-gradient(135deg, #25d366, #16a34a);
                color: #fff;
                font-weight: 700;
                font-size: 0.82rem;
                cursor: pointer;
                display: inline-flex;
                align-items: center;
                gap: 0.35rem;
                flex-shrink: 0;
            }

            /* ── Linha do botão flutuante + tooltip ── */
            .lb-dock-fab-row {
                display: flex;
                align-items: center;
                gap: 0.65rem;
            }
            #lb-wa-dock {
                position: relative;
                flex-shrink: 0;
                width: 56px;
                height: 56px;
                border-radius: 50%;
                display: flex;
                align-items: center;
                justify-content: center;
                color: #ffffff;
                background: linear-gradient(135deg, #25d366 0%, #16a34a 100%);
                border: 2px solid rgba(255, 255, 255, 0.22);
                box-shadow: 0 8px 26px rgba(37, 211, 102, 0.36), 0 4px 12px rgba(0, 0, 0, 0.45);
                cursor: pointer;
                transition: transform 0.22s ease, box-shadow 0.22s ease;
            }
            #lb-wa-dock:hover {
                transform: translateY(-2px) scale(1.04);
                box-shadow: 0 12px 32px rgba(37, 211, 102, 0.48);
            }
            .lb-dock-wa-pulse {
                position: absolute;
                inset: -3px;
                border-radius: 50%;
                pointer-events: none;
                border: 2px solid rgba(37, 211, 102, 0.5);
                animation: lb-waPulse 2.6s ease-out infinite;
            }
            #lb-wa-dock .fab,
            #lb-wa-dock .fas {
                position: relative;
                z-index: 1;
                font-size: 1.55rem;
                line-height: 1;
            }
            @keyframes lb-waPulse {
                0% { transform: scale(1); opacity: 0.7; }
                75% { transform: scale(1.24); opacity: 0; }
                100% { opacity: 0; }
            }

            .lb-wa-tooltip {
                position: relative;
                background: rgba(16, 21, 31, 0.96);
                color: #f5f2eb;
                padding: 0.52rem 0.85rem;
                border-radius: 12px;
                font-size: 0.76rem;
                font-weight: 600;
                white-space: nowrap;
                box-shadow: 0 10px 26px rgba(0, 0, 0, 0.52);
                border: 1px solid rgba(200, 169, 110, 0.34);
                display: flex;
                align-items: center;
                gap: 0.45rem;
                opacity: 0;
                transform: translateX(8px);
                pointer-events: none;
                transition: opacity 0.25s ease, transform 0.25s ease;
            }
            .lb-wa-tooltip-dot {
                width: 7px;
                height: 7px;
                border-radius: 50%;
                background: #22c55e;
                box-shadow: 0 0 8px #22c55e;
                flex-shrink: 0;
            }
            #lb-contact-dock.tooltip-visible:not(.panel-open) .lb-wa-tooltip,
            #lb-contact-dock:not(.panel-open):hover .lb-wa-tooltip {
                opacity: 1;
                transform: translateX(0);
                pointer-events: auto;
            }
            .lb-wa-tooltip-close {
                background: none;
                border: none;
                color: rgba(203, 213, 225, 0.55);
                cursor: pointer;
                font-size: 0.78rem;
                padding: 0 0 0 0.25rem;
                line-height: 1;
            }
            .lb-wa-tooltip-close:hover { color: #fff; }

            #scroll-top-btn {
                right: max(1.55rem, env(safe-area-inset-right, 0px)) !important;
                bottom: calc(5.5rem + env(safe-area-inset-bottom, 0px)) !important;
                z-index: 985 !important;
            }
            body.modal-open #lb-contact-dock,
            body.quiz-modal-open #lb-contact-dock {
                opacity: 0 !important;
                pointer-events: none !important;
            }
            @media (max-width: 680px) {
                #lb-contact-dock {
                    bottom: max(0.95rem, env(safe-area-inset-bottom, 0px));
                    right: max(0.95rem, env(safe-area-inset-right, 0px));
                    transition: bottom 0.25s cubic-bezier(0.22, 1, 0.36, 1);
                }
                body.lb-privacy-open #lb-contact-dock {
                    bottom: calc(5.2rem + env(safe-area-inset-bottom, 0px));
                }
                #lb-wa-dock { width: 52px; height: 52px; }
                .lb-wa-tooltip {
                    display: none !important;
                }
                #scroll-top-btn {
                    right: max(1.15rem, env(safe-area-inset-right, 0px)) !important;
                    bottom: calc(4.9rem + env(safe-area-inset-bottom, 0px)) !important;
                }
                body.lb-privacy-open #scroll-top-btn {
                    bottom: calc(9.2rem + env(safe-area-inset-bottom, 0px)) !important;
                }
            }
            body.admin-page #lb-contact-dock { display: none !important; }
            `;
            document.head.appendChild(style);
        }

        const dock = document.createElement('div');
        dock.id = 'lb-contact-dock';

        const panel = document.createElement('div');
        panel.id = 'lb-concierge-panel';
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-label', 'Atendimento rápido com Leandro Bomfim');
        panel.innerHTML = `
            <div class="lb-cp-header">
                <div class="lb-cp-identity">
                    <div class="lb-cp-avatar">LB</div>
                    <div>
                        <div class="lb-cp-name">Leandro Bomfim</div>
                        <div class="lb-cp-status"><span class="lb-cp-dot"></span> Online · Responde em &lt; 1h</div>
                    </div>
                </div>
                <button type="button" class="lb-cp-close" id="lb-cp-close" aria-label="Fechar atendimento">&times;</button>
            </div>
            <div class="lb-cp-body">
                <div class="lb-cp-greeting">
                    Olá! Como posso ajudar na sua busca no Rio de Janeiro? Escolha uma opção ou envie sua pergunta direta:
                </div>
                <div class="lb-cp-quick-list">
                    <button type="button" class="lb-cp-quick-btn" data-msg="Olá Leandro! Quero buscar um imóvel no Rio de Janeiro e gostaria da sua indicação.">
                        <span>Quero buscar um imóvel</span>
                        <i class="fab fa-whatsapp" aria-hidden="true"></i>
                    </button>
                    <button type="button" class="lb-cp-quick-btn" data-msg="Olá Leandro! Gostaria de conhecer imóveis exclusivos fora do catálogo (off-market).">
                        <span>Opções exclusivas (off-market)</span>
                        <i class="fab fa-whatsapp" aria-hidden="true"></i>
                    </button>
                    <button type="button" class="lb-cp-quick-btn" data-msg="Olá Leandro! Gostaria de agendar uma visita ou tirar uma dúvida sobre um imóvel.">
                        <span>Agendar visita ou tirar dúvida</span>
                        <i class="fab fa-whatsapp" aria-hidden="true"></i>
                    </button>
                </div>
                <form class="lb-cp-form" id="lb-cp-form">
                    <input type="text" class="lb-cp-input" id="lb-cp-input" placeholder="Escreva sua dúvida aqui..." autocomplete="off" maxlength="240">
                    <button type="submit" class="lb-cp-send" aria-label="Enviar no WhatsApp">
                        <i class="fab fa-whatsapp" aria-hidden="true"></i> Enviar
                    </button>
                </form>
            </div>
        `;

        const fabRow = document.createElement('div');
        fabRow.className = 'lb-dock-fab-row';

        const tooltip = document.createElement('div');
        tooltip.className = 'lb-wa-tooltip';
        tooltip.setAttribute('role', 'status');
        tooltip.innerHTML = `
            <span class="lb-wa-tooltip-dot" aria-hidden="true"></span>
            <span>Dúvidas? Respondo em menos de 1h</span>
            <button type="button" class="lb-wa-tooltip-close" aria-label="Fechar aviso">&times;</button>
        `;

        const waBtn = document.createElement('button');
        waBtn.id = 'lb-wa-dock';
        waBtn.type = 'button';
        waBtn.setAttribute('aria-label', 'Abrir atendimento rápido no WhatsApp');
        waBtn.setAttribute('aria-expanded', 'false');
        waBtn.innerHTML = '<span class="lb-dock-wa-pulse" aria-hidden="true"></span><i class="fab fa-whatsapp" aria-hidden="true"></i>';

        fabRow.appendChild(tooltip);
        fabRow.appendChild(waBtn);
        dock.appendChild(panel);
        dock.appendChild(fabRow);
        document.body.appendChild(dock);

        function setPanelOpen(open) {
            panel.classList.toggle('open', open);
            dock.classList.toggle('panel-open', open);
            waBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
            waBtn.innerHTML = open
                ? '<i class="fas fa-times" aria-hidden="true"></i>'
                : '<span class="lb-dock-wa-pulse" aria-hidden="true"></span><i class="fab fa-whatsapp" aria-hidden="true"></i>';
            if (open) {
                dock.classList.remove('tooltip-visible');
                const inp = document.getElementById('lb-cp-input');
                if (inp) setTimeout(() => inp.focus(), 60);
            }
        }

        waBtn.addEventListener('click', () => setPanelOpen(!panel.classList.contains('open')));
        panel.querySelector('#lb-cp-close')?.addEventListener('click', () => setPanelOpen(false));

        panel.querySelectorAll('.lb-cp-quick-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const msg = btn.dataset.msg || '';
                if (typeof window.trackWhatsAppClick === 'function') window.trackWhatsAppClick('concierge_quick');
                window.open(getWaHref(msg), '_blank', 'noopener,noreferrer');
                setPanelOpen(false);
            });
        });

        panel.querySelector('#lb-cp-form')?.addEventListener('submit', (e) => {
            e.preventDefault();
            const inp = document.getElementById('lb-cp-input');
            const val = (inp?.value || '').trim();
            const msg = val ? `Olá Leandro! Vim pelo site:\n${val}` : 'Olá Leandro! Gostaria de conversar sobre imóveis.';
            if (typeof window.trackWhatsAppClick === 'function') window.trackWhatsAppClick('concierge_message');
            window.open(getWaHref(msg), '_blank', 'noopener,noreferrer');
            if (inp) inp.value = '';
            setPanelOpen(false);
        });

        tooltip.querySelector('.lb-wa-tooltip-close')?.addEventListener('click', (e) => {
            e.stopPropagation();
            dock.classList.remove('tooltip-visible');
            try { sessionStorage.setItem('_lb_wa_tip_closed', '1'); } catch { }
        });

        document.addEventListener('click', (e) => {
            if (panel.classList.contains('open') && !dock.contains(e.target)) setPanelOpen(false);
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && panel.classList.contains('open')) setPanelOpen(false);
        });

        try {
            if (!sessionStorage.getItem('_lb_wa_tip_closed')) {
                setTimeout(() => {
                    const isMobile = window.matchMedia && window.matchMedia('(max-width: 680px)').matches;
                    const privacyVisible = !!document.getElementById('lb-privacy-banner');
                    if (!isMobile && !privacyVisible && !panel.classList.contains('open') && !document.body.classList.contains('modal-open') && !document.body.classList.contains('quiz-modal-open')) {
                        dock.classList.add('tooltip-visible');
                        setTimeout(() => dock.classList.remove('tooltip-visible'), 6500);
                    }
                }, 3200);
            }
        } catch { }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', createWidget, { once: true });
    } else {
        createWidget();
    }
})();
