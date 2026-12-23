// ============================================================
//  CONFIG.JS — Configuração Central, Helpers & Componentes UI
//  Leandro Bomfim | Corretor de Imóveis (CRECI-RJ 97315)
//  Compatível com GitHub Pages / Firebase Hosting (estático)
// ============================================================

(function (global) {
    'use strict';

    const currentHost = (typeof window !== 'undefined' && window.location && window.location.hostname)
        ? window.location.hostname
        : '';
    const isLocalHost = !currentHost || currentHost === 'localhost' || currentHost === '127.0.0.1';
    const activeDomain = isLocalHost ? 'leandrobomfim.com.br' : currentHost;
    const activeOrigin = (typeof window !== 'undefined' && window.location && /^https?:\/\//i.test(window.location.origin))
        ? window.location.origin
        : 'https://leandrobomfim.com.br';

    const SITE_CONFIG = {
        brandName: 'Leandro Bomfim',
        brandFullName: 'Leandro Bomfim Imóveis',
        brandMonogram: 'LB',
        creci: 'CRECI-RJ 97315',
        tagline: 'Especialista em imóveis de alto padrão na Zona Sul, Barra da Tijuca e Recreio.',
        city: 'Rio de Janeiro, RJ',
        domain: activeDomain,
        canonicalOrigin: 'https://leandrobomfim.com.br',
        activeOrigin: activeOrigin,
        whatsappNumber: '5521981424469',
        phoneDisplay: '(21) 98142-4469',
        phoneHref: 'tel:+5521981424469',
        email: 'leandromorenno007@gmail.com',
        instagramHandle: '@leopbomfim',
        instagramUrl: 'https://instagram.com/leopbomfim',
        responseTimeLabel: 'Responde em menos de 1h',
        profilePhoto: 'https://files.catbox.moe/nqdyup.png',
        year: new Date().getFullYear() >= 2026 ? new Date().getFullYear() : 2026,

        hours: {
            weekdaysLabel: 'Segunda – Sexta',
            weekdaysTime: '08:00 – 20:00',
            saturdayLabel: 'Sábado',
            saturdayTime: '09:00 – 18:00',
            sundayLabel: 'Domingo',
            sundayTime: 'Sob agendamento',
            summary: 'Seg–Sex 08h–20h · Sáb 09h–18h',
        },

        whatsappMessages: {
            default: 'Olá Leandro! Gostaria de conversar sobre imóveis de alto padrão no Rio de Janeiro.',
            header: 'Olá Leandro! Vim pelo site e gostaria de uma consultoria para encontrar um imóvel.',
            offMarket: 'Olá Leandro! Não encontrei exatamente o que procuro no catálogo e gostaria de conhecer opções exclusivas (off-market).',
            lgpd: 'Olá Leandro! Gostaria de informações sobre meus dados pessoais (LGPD).',
            schedule: 'Olá Leandro! Gostaria de agendar um atendimento para falar sobre imóveis.',
        },

        regions: {
            'zona-sul': [
                'Ipanema', 'Leblon', 'Copacabana', 'Botafogo', 'Flamengo',
                'Lagoa', 'Jardim Botânico', 'Gávea', 'Humaitá', 'Laranjeiras', 'Urca', 'São Conrado',
            ],
            'barra-recreio': [
                'Barra da Tijuca', 'Barra Olímpica', 'Recreio dos Bandeirantes',
                'Jacarepaguá', 'Vargem Grande', 'Vargem Pequena',
                'Pedra de Guaratiba', 'Grumari', 'Camorim', 'Taquara', 'Curicica', 'Joá', 'Itanhangá',
            ],
        },

        quickBadges: [
            'Lançamento',
            'Exclusivo',
            'Pronto para morar',
            'Oportunidade',
            'Vista Mar',
            'Alto Padrão',
            'Aceita Permuta',
        ],

        quickFeatures: [
            'Vista Mar',
            'Varanda Gourmet',
            'Portaria 24h',
            'Piscina',
            'Academia',
            'Reformado',
            'Perto do Metrô',
            'Perto da Praia',
            'Pet Friendly',
            'Área de Lazer Completa',
            'Mobiliado',
            'Sol da Manhã',
            'Elevador Privativo',
            'Segurança 24h',
        ],
    };

    // ══════════════════════════════════════════════════════════
    //  HELPERS REUTILIZÁVEIS
    // ══════════════════════════════════════════════════════════
    function escapeHtml(str) {
        if (str == null) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function sanitizeUrl(url, fallback) {
        const s = String(url || '').trim();
        if (!s) return fallback || '';
        if (/^(javascript|data|vbscript):/i.test(s)) return fallback || '#';
        return s;
    }

    function formatCurrencyBRL(value) {
        const num = Number(value);
        if (!Number.isFinite(num) || num <= 0) return '';
        return 'R$ ' + Math.round(num).toLocaleString('pt-BR');
    }

    function pluralize(count, singular, plural) {
        const n = Number(count) || 0;
        return n === 1 ? singular : plural;
    }

    function pluralizeWithCount(count, singular, plural) {
        const n = Number(count) || 0;
        return `${n} ${pluralize(n, singular, plural)}`;
    }

    function buildWhatsAppUrl(message, customNumber) {
        const num = String(customNumber || SITE_CONFIG.whatsappNumber).replace(/\D/g, '');
        const text = message || SITE_CONFIG.whatsappMessages.default;
        return `https://wa.me/${num}?text=${encodeURIComponent(text)}`;
    }

    /**
     * Calcula o texto de exibição do preço de um imóvel (100% retrocompatível).
     * Retorna { display, isPill, numericPrice, hasPrice }
     */
    function formatPropertyPrice(imo) {
        if (!imo) return { display: 'Sob consulta', isPill: false, numericPrice: 0, hasPrice: false };

        const precoModo = imo.precoModo || 'normal';
        const precoTextoLivre = String(imo.precoTexto || '').trim();
        const precoNum = parseFloat(imo.preco);
        const hasValidNum = Number.isFinite(precoNum) && precoNum > 0;
        const isTerreno = imo.tipo === 'Terreno';

        // 1) Modo livre (texto customizado pelo ADM)
        if (precoModo === 'livre' && precoTextoLivre) {
            return { display: precoTextoLivre, isPill: false, numericPrice: hasValidNum ? precoNum : 0, hasPrice: true };
        }
        // Também respeita precoTexto caso esteja preenchido e não haja preço numérico
        if (precoTextoLivre && !hasValidNum && precoModo !== 'lancamento') {
            return { display: precoTextoLivre, isPill: false, numericPrice: 0, hasPrice: true };
        }

        // 2) Modo lançamento
        if (precoModo === 'lancamento') {
            const aPartir = parseFloat(imo?.lancamento?.aPartirDe);
            if (Number.isFinite(aPartir) && aPartir > 0) {
                return {
                    display: `A partir de R$ ${Math.round(aPartir).toLocaleString('pt-BR')}`,
                    isPill: false,
                    numericPrice: aPartir,
                    hasPrice: true,
                    isLaunch: true,
                };
            }
            return {
                display: precoTextoLivre || 'Sob consulta',
                isPill: false,
                numericPrice: 0,
                hasPrice: false,
                isLaunch: true,
            };
        }

        // 3) Modo normal com valor numérico válido
        if (hasValidNum) {
            const formatted = Math.round(precoNum).toLocaleString('pt-BR');
            return {
                display: (isTerreno && imo.precoTipo === 'por_m2') ? `R$ ${formatted}/m²` : `R$ ${formatted}`,
                isPill: false,
                numericPrice: precoNum,
                hasPrice: true,
            };
        }

        // 4) Sem valor definido
        return { display: 'Sob consulta', isPill: false, numericPrice: 0, hasPrice: false };
    }

    /**
     * Retorna os selos/badges customizados ou inferidos do imóvel
     */
    function getPropertyBadges(imo) {
        if (!imo) return [];
        const badges = [];
        if (Array.isArray(imo.selos)) {
            imo.selos.forEach(s => {
                const t = String(s || '').trim();
                if (t && !badges.includes(t)) badges.push(t);
            });
        } else if (typeof imo.selo === 'string' && imo.selo.trim()) {
            badges.push(imo.selo.trim());
        }
        if (imo.precoModo === 'lancamento' && !badges.some(b => b.toLowerCase().includes('lançamento') || b.toLowerCase().includes('lancamento'))) {
            badges.unshift('Lançamento');
        }
        return badges;
    }

    /**
     * Retorna CTA de WhatsApp inteligente para o imóvel
     */
    function getPropertyWhatsAppCTA(imo) {
        if (!imo) return 'Consultar no WhatsApp';
        const custom = String(imo.ctaTexto || '').trim();
        if (custom) return custom;
        if (imo.precoModo === 'lancamento' || getPropertyBadges(imo).some(b => /lan[çc]amento/i.test(b))) {
            return 'Receber tabela e plantas no WhatsApp';
        }
        return 'Consultar valor e agendar visita';
    }

    /**
     * Validação e normalização de URL de vídeo (YouTube, Vimeo, Dailymotion, .mp4/.webm/.mov/.ogg)
     * Retorna objeto estruturado ou null se inválida/não suportada.
     */
    function parseVideoUrl(rawUrl) {
        const url = String(rawUrl || '').trim();
        if (!url) return null;
        if (!/^https?:\/\//i.test(url)) return null;

        // YouTube (watch?v=, youtu.be/, shorts/, embed/, live/)
        let m;
        if ((m = url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/))) {
            const id = m[1];
            return {
                valid: true,
                provider: 'youtube',
                id,
                originalUrl: url,
                embedUrl: `https://www.youtube.com/embed/${id}?rel=0&playsinline=1&enablejsapi=1`,
                thumbUrl: `https://img.youtube.com/vi/${id}/hqdefault.jpg`,
                thumbSmallUrl: `https://img.youtube.com/vi/${id}/mqdefault.jpg`,
                label: 'YouTube',
            };
        }

        // Vimeo
        if ((m = url.match(/(?:player\.)?vimeo\.com\/(?:video\/)?(\d+)/))) {
            const id = m[1];
            return {
                valid: true,
                provider: 'vimeo',
                id,
                originalUrl: url,
                embedUrl: `https://player.vimeo.com/video/${id}?autoplay=1&badge=0&autopause=0`,
                thumbUrl: null,
                label: 'Vimeo',
            };
        }

        // Dailymotion
        if ((m = url.match(/dailymotion\.com\/(?:embed\/)?video\/([a-zA-Z0-9]+)/))) {
            const id = m[1];
            return {
                valid: true,
                provider: 'dailymotion',
                id,
                originalUrl: url,
                embedUrl: `https://www.dailymotion.com/embed/video/${id}?autoplay=1`,
                thumbUrl: `https://www.dailymotion.com/thumbnail/video/${id}`,
                label: 'Dailymotion',
            };
        }

        // Vídeo nativo (.mp4, .webm, .ogg, .mov, .m4v)
        try {
            const parsed = new URL(url);
            const cleanPath = parsed.pathname.toLowerCase();
            if (/\.(mp4|webm|ogg|mov|m4v)(\b|$)/i.test(cleanPath)) {
                return {
                    valid: true,
                    provider: 'native',
                    id: null,
                    originalUrl: url,
                    embedUrl: url,
                    thumbUrl: null,
                    label: 'Vídeo direto',
                };
            }
        } catch {
            return null;
        }

        return null;
    }

    function isValidVideoUrl(url) {
        return !!parseVideoUrl(url);
    }

    function getValidVideos(imo) {
        if (!imo) return [];
        const rawList = Array.isArray(imo.videos) && imo.videos.length
            ? imo.videos
            : (imo.video ? [imo.video] : []);
        const valid = [];
        const seen = new Set();
        rawList.forEach(v => {
            const parsed = parseVideoUrl(v);
            if (parsed && !seen.has(parsed.embedUrl)) {
                seen.add(parsed.embedUrl);
                valid.push(parsed);
            }
        });
        return valid;
    }

    /**
     * Gera um placeholder SVG inline elegante no tema escuro do site (zero dependência externa)
     */
    function getImageFallbackDataUri(options) {
        const opts = options || {};
        const kind = opts.kind || 'property'; // 'property' | 'profile' | 'thumb'
        const label = String(opts.label || (kind === 'profile' ? 'LB' : 'Foto em atualização')).slice(0, 28);
        const safeLabel = label.replace(/[&<>'"]/g, '');

        if (kind === 'profile') {
            const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 450" width="360" height="450">
                <defs>
                    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0%" stop-color="#171d29"/>
                        <stop offset="100%" stop-color="#0a0d12"/>
                    </linearGradient>
                    <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0%" stop-color="#dfc38c"/>
                        <stop offset="100%" stop-color="#a88649"/>
                    </linearGradient>
                </defs>
                <rect width="360" height="450" fill="url(#bg)"/>
                <rect x="20" y="20" width="320" height="410" rx="16" fill="none" stroke="url(#gold)" stroke-opacity="0.28" stroke-width="1.2"/>
                <circle cx="180" cy="170" r="56" fill="url(#gold)" opacity="0.14"/>
                <circle cx="180" cy="170" r="44" fill="none" stroke="#c8a96e" stroke-width="1.8" opacity="0.72"/>
                <text x="180" y="182" text-anchor="middle" fill="#f5f2eb" font-family="Georgia, serif" font-size="36" font-weight="600" letter-spacing="3">LB</text>
                <text x="180" y="278" text-anchor="middle" fill="#f5f2eb" font-family="Georgia, serif" font-size="18" letter-spacing="2">LEANDRO BOMFIM</text>
                <text x="180" y="304" text-anchor="middle" fill="#c8a96e" font-family="Arial, sans-serif" font-size="11" letter-spacing="3">CRECI-RJ 97315</text>
            </svg>`;
            return 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg);
        }

        const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 540" width="800" height="540">
            <defs>
                <linearGradient id="pbg" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stop-color="#141923"/>
                    <stop offset="55%" stop-color="#10151f"/>
                    <stop offset="100%" stop-color="#090c11"/>
                </linearGradient>
                <radialGradient id="glow" cx="50%" cy="42%" r="52%">
                    <stop offset="0%" stop-color="#c8a96e" stop-opacity="0.16"/>
                    <stop offset="100%" stop-color="#c8a96e" stop-opacity="0"/>
                </radialGradient>
            </defs>
            <rect width="800" height="540" fill="url(#pbg)"/>
            <rect width="800" height="540" fill="url(#glow)"/>
            <rect x="28" y="28" width="744" height="484" rx="14" fill="none" stroke="#c8a96e" stroke-opacity="0.16" stroke-width="1"/>
            <g transform="translate(400 226)" fill="none" stroke="#c8a96e" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" opacity="0.88">
                <rect x="-50" y="-42" width="100" height="84" rx="16" fill="rgba(200,169,110,0.06)" stroke="rgba(200,169,110,0.34)"/>
                <path d="M-24 6 L0 -16 L24 6"/>
                <path d="M-16 2 V20 H16 V2"/>
                <rect x="-4.5" y="9" width="9" height="11" rx="1"/>
            </g>
            <text x="400" y="320" text-anchor="middle" fill="#f5f2eb" font-family="Georgia, serif" font-size="22" font-weight="600" letter-spacing="2">LEANDRO BOMFIM</text>
            <text x="400" y="350" text-anchor="middle" fill="#c8a96e" font-family="Arial, sans-serif" font-size="12" letter-spacing="2.8">${safeLabel.toUpperCase()}</text>
        </svg>`;
        return 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg);
    }

    /**
     * Aplica fallback elegante em qualquer <img> quebrada, com 1 retry inteligente antes de desistir
     */
    function _canAppendRetryParam(url) {
        if (!/^https?:\/\//i.test(url)) return false;
        // Evita invalidar URLs assinadas (AWS/Firebase/GCS)
        if (/[?&](X-Amz-|Signature=|token=|GoogleAccessId=)/i.test(url)) return false;
        return true;
    }

    function applyImageFallback(imgEl, kind, label) {
        if (!imgEl || imgEl.dataset.lbFallbackApplied === '1') return;
        const currentAttr = (imgEl.getAttribute('src') || '').trim();
        // Nunca aplica fallback se o <img> estiver propositalmente sem src
        if (!currentAttr || currentAttr.startsWith('data:')) return;

        // 1 tentativa automática sem Referer antes de mostrar placeholder (contorna instabilidade/hotlink)
        if (imgEl.dataset.lbRetried !== '1' && /^https?:\/\//i.test(currentAttr)) {
            imgEl.dataset.lbRetried = '1';
            imgEl.referrerPolicy = 'no-referrer';
            if (_canAppendRetryParam(currentAttr)) {
                const sep = currentAttr.includes('?') ? '&' : '?';
                imgEl.src = `${currentAttr}${sep}_lbr=1`;
            } else {
                imgEl.src = currentAttr;
            }
            return;
        }

        imgEl.dataset.lbFallbackApplied = '1';
        imgEl.classList.add('lb-img-fallback');
        imgEl.src = getImageFallbackDataUri({ kind: kind || 'property', label: label || 'Foto em atualização' });
    }

    function setImgSrcSafely(imgEl, url, kind, label) {
        if (!imgEl) return;
        const clean = String(url || '').trim();
        delete imgEl.dataset.lbFallbackApplied;
        delete imgEl.dataset.lbRetried;
        imgEl.classList.remove('lb-img-fallback');
        imgEl.referrerPolicy = 'no-referrer';
        if (!clean) {
            imgEl.dataset.lbFallbackApplied = '1';
            imgEl.classList.add('lb-img-fallback');
            imgEl.src = getImageFallbackDataUri({ kind: kind || 'property', label: label || 'Foto em atualização' });
            return;
        }
        imgEl.src = clean;
    }

    /**
     * Normaliza capitalização de frase no banner promocional (ex: "o seu conforto começa aqui!" -> "O seu conforto começa aqui!")
     */
    function normalizeBannerTitle(text) {
        const s = String(text || '').trim();
        if (!s) return '';
        // Se estiver tudo em minúsculas ou começar com minúscula, ajusta primeira letra
        if (s === s.toLowerCase() || /^[a-zà-ú]/.test(s)) {
            return s.charAt(0).toUpperCase() + s.slice(1);
        }
        return s;
    }

    // Ícone SVG inline para substituir símbolos Unicode quebrados (como ✦)
    const SPARKLE_SVG = '<svg class="lb-sparkle-svg" viewBox="0 0 16 16" width="12" height="12" fill="currentColor" aria-hidden="true"><path d="M8 0.8L9.8 6.2L15.2 8L9.8 9.8L8 15.2L6.2 9.8L0.8 8L6.2 6.2L8 0.8Z"/></svg>';

    // ══════════════════════════════════════════════════════════
    //  COMPONENTES REUTILIZÁVEIS (HEADER, FOOTER, FALLBACKS)
    // ══════════════════════════════════════════════════════════
    function getActivePageKey() {
        const p = (window.location.pathname || '').toLowerCase();
        if (p.includes('imoveis')) return 'imoveis';
        if (p.includes('contato')) return 'contato';
        if (p.includes('termos')) return 'termos';
        if (p.includes('privacidade')) return 'privacidade';
        return 'index';
    }

    function renderSharedHeader(targetEl) {
        const header = targetEl || document.querySelector('header[data-shared-header]');
        if (!header) return;
        const page = getActivePageKey();
        const waUrl = buildWhatsAppUrl(SITE_CONFIG.whatsappMessages.header);

        header.innerHTML = `
            <nav aria-label="Navegação principal">
                <a href="index.html" class="logo" aria-label="${escapeHtml(SITE_CONFIG.brandFullName)} — Ir para o início">
                    <span class="logo-text"><span>${escapeHtml(SITE_CONFIG.brandMonogram)}</span></span>
                    <span class="logo-full">${escapeHtml(SITE_CONFIG.brandName)}</span>
                </a>
                <ul>
                    <li><a href="index.html"${page === 'index' ? ' class="active" aria-current="page"' : ''}>Início</a></li>
                    <li><a href="imoveis.html"${page === 'imoveis' ? ' class="active" aria-current="page"' : ''}>Imóveis</a></li>
                    <li><a href="contato.html"${page === 'contato' ? ' class="active" aria-current="page"' : ''}>Contato</a></li>
                    <li class="nav-wa-mobile-item">
                        <a href="${waUrl}" target="_blank" rel="noopener noreferrer" class="nav-wa-mobile-link"
                           onclick="if(typeof trackWhatsAppClick==='function') trackWhatsAppClick('header_mobile')">
                            <i class="fab fa-whatsapp" aria-hidden="true"></i> Falar no WhatsApp
                        </a>
                    </li>
                </ul>
                <div class="nav-actions">
                    <a href="${waUrl}" target="_blank" rel="noopener noreferrer" class="nav-whatsapp-cta"
                       aria-label="Falar com Leandro Bomfim no WhatsApp"
                       onclick="if(typeof trackWhatsAppClick==='function') trackWhatsAppClick('header_desktop')">
                        <i class="fab fa-whatsapp" aria-hidden="true"></i>
                        <span>WhatsApp</span>
                    </a>
                    <button type="button" class="menu-toggle" id="menu-toggle" aria-label="Abrir menu de navegação" aria-expanded="false">
                        <span></span>
                        <span></span>
                        <span></span>
                    </button>
                </div>
            </nav>
        `;
    }

    function renderSharedFooter(targetEl) {
        const footer = targetEl || document.querySelector('footer[data-shared-footer]');
        if (!footer) return;
        const page = getActivePageKey();
        const waUrl = buildWhatsAppUrl(SITE_CONFIG.whatsappMessages.default);

        footer.classList.add('footer-rich');
        footer.innerHTML = `
            <div class="footer-grid">
                <div class="footer-brand">
                    <div class="footer-logo">
                        <span class="logo-text"><span>${escapeHtml(SITE_CONFIG.brandMonogram)}</span></span>
                        <span class="footer-logo-name">${escapeHtml(SITE_CONFIG.brandName)}</span>
                    </div>
                    <p class="footer-tagline">Corretor de imóveis especialista em alto padrão na Zona Sul, Barra da Tijuca e Recreio. ${escapeHtml(SITE_CONFIG.creci)}.</p>
                    <div class="footer-socials">
                        <a href="${waUrl}" target="_blank" rel="noopener noreferrer" aria-label="WhatsApp" class="footer-social-link"
                           onclick="if(typeof trackWhatsAppClick==='function') trackWhatsAppClick('footer_icon')">
                            <i class="fab fa-whatsapp" aria-hidden="true"></i>
                        </a>
                        <a href="${escapeHtml(SITE_CONFIG.instagramUrl)}" target="_blank" rel="noopener noreferrer" aria-label="Instagram" class="footer-social-link">
                            <i class="fab fa-instagram" aria-hidden="true"></i>
                        </a>
                        <a href="mailto:${escapeHtml(SITE_CONFIG.email)}" aria-label="E-mail" class="footer-social-link">
                            <i class="fas fa-envelope" aria-hidden="true"></i>
                        </a>
                    </div>
                </div>
                <div class="footer-links">
                    <h2 class="footer-heading">Navegação</h2>
                    <ul>
                        <li><a href="index.html"${page === 'index' ? ' class="active"' : ''}>Início</a></li>
                        <li><a href="imoveis.html"${page === 'imoveis' ? ' class="active"' : ''}>Imóveis</a></li>
                        <li><a href="contato.html"${page === 'contato' ? ' class="active"' : ''}>Contato</a></li>
                        <li><a href="privacidade.html"${page === 'privacidade' ? ' class="active"' : ''}>Privacidade (LGPD)</a></li>
                        <li><a href="termos.html"${page === 'termos' ? ' class="active"' : ''}>Termos de Uso</a></li>
                    </ul>
                </div>
                <div class="footer-contact">
                    <h2 class="footer-heading">Contato</h2>
                    <a href="${waUrl}" class="footer-contact-item" target="_blank" rel="noopener noreferrer"
                       onclick="if(typeof trackWhatsAppClick==='function') trackWhatsAppClick('footer_phone')">
                        <i class="fab fa-whatsapp" aria-hidden="true"></i>
                        <span>${escapeHtml(SITE_CONFIG.phoneDisplay)}</span>
                    </a>
                    <a href="mailto:${escapeHtml(SITE_CONFIG.email)}" class="footer-contact-item footer-contact-email">
                        <i class="fas fa-envelope" aria-hidden="true"></i>
                        <span>${escapeHtml(SITE_CONFIG.email)}</span>
                    </a>
                    <a href="${escapeHtml(SITE_CONFIG.instagramUrl)}" class="footer-contact-item" target="_blank" rel="noopener noreferrer">
                        <i class="fab fa-instagram" aria-hidden="true"></i>
                        <span>${escapeHtml(SITE_CONFIG.instagramHandle)}</span>
                    </a>
                </div>
            </div>
            <div class="footer-bottom">
                <p>&copy; ${SITE_CONFIG.year} ${escapeHtml(SITE_CONFIG.brandFullName)}. Todos os direitos reservados.</p>
                <p class="footer-creci">${escapeHtml(SITE_CONFIG.creci)} &nbsp;·&nbsp; ${escapeHtml(SITE_CONFIG.city)}</p>
            </div>
        `;
    }

    function initDynamicConfigBindings() {
        // Preenche qualquer elemento marcado com data-config-domain / data-config-email / etc.
        document.querySelectorAll('[data-config-domain]').forEach(el => {
            el.textContent = SITE_CONFIG.domain;
        });
        document.querySelectorAll('[data-config-creci]').forEach(el => {
            el.textContent = SITE_CONFIG.creci;
        });
        document.querySelectorAll('[data-config-phone]').forEach(el => {
            el.textContent = SITE_CONFIG.phoneDisplay;
        });
        document.querySelectorAll('[data-config-email]').forEach(el => {
            el.textContent = SITE_CONFIG.email;
        });
    }

    function initGlobalImageFallbacks() {
        // Garante no-referrer em imagens externas já presentes no DOM
        document.querySelectorAll('img[src^="http"]').forEach(img => {
            if (!img.getAttribute('referrerpolicy')) img.referrerPolicy = 'no-referrer';
        });

        // Escuta erros em qualquer imagem da página pública para nunca exibir ícone quebrado
        document.addEventListener('error', function (ev) {
            const target = ev.target;
            if (!target || target.tagName !== 'IMG') return;
            const rawSrc = (target.getAttribute('src') || '').trim();
            if (!rawSrc || rawSrc.startsWith('data:')) return;
            if (target.dataset.lbFallbackApplied === '1') return;
            const kind = target.dataset.fallbackKind || (target.classList.contains('profile-image') || target.classList.contains('editorial-portrait-img') || target.classList.contains('contato-profile-photo') ? 'profile' : 'property');
            const label = target.dataset.fallbackLabel || (kind === 'profile' ? 'LB' : 'Foto em atualização');
            applyImageFallback(target, kind, label);
        }, true);

        // Só verifica imagens já falhadas após o evento 'load' (evita fallback prematuro em redes lentas/lazy)
        function auditLoadedImages() {
            document.querySelectorAll('img').forEach(img => {
                const rawSrc = (img.getAttribute('src') || '').trim();
                if (!rawSrc || rawSrc.startsWith('data:')) return;
                if (img.loading === 'lazy' && img.offsetParent === null) return;
                if (img.complete && img.naturalWidth === 0) {
                    const kind = img.dataset.fallbackKind || (img.classList.contains('profile-image') || img.classList.contains('editorial-portrait-img') || img.classList.contains('contato-profile-photo') ? 'profile' : 'property');
                    applyImageFallback(img, kind, img.dataset.fallbackLabel);
                }
            });
        }

        if (document.readyState === 'complete') {
            auditLoadedImages();
        } else {
            window.addEventListener('load', auditLoadedImages, { once: true });
        }
    }

    const LBHelpers = {
        escapeHtml,
        sanitizeUrl,
        formatCurrencyBRL,
        formatPropertyPrice,
        getPropertyBadges,
        getPropertyWhatsAppCTA,
        pluralize,
        pluralizeWithCount,
        buildWhatsAppUrl,
        parseVideoUrl,
        isValidVideoUrl,
        getValidVideos,
        getImageFallbackDataUri,
        applyImageFallback,
        setImgSrcSafely,
        normalizeBannerTitle,
        SPARKLE_SVG,
    };

    const LBUIComponents = {
        renderSharedHeader,
        renderSharedFooter,
        initDynamicConfigBindings,
        initGlobalImageFallbacks,
    };

    global.SITE_CONFIG = SITE_CONFIG;
    global.LBHelpers = LBHelpers;
    global.LBUIComponents = LBUIComponents;

    // Auto-renderização rápida para páginas públicas (não interfere no admin)
    function bootPublicSharedUI() {
        if (document.body && document.body.classList.contains('admin-page')) return;
        renderSharedHeader();
        renderSharedFooter();
        initDynamicConfigBindings();
        initGlobalImageFallbacks();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bootPublicSharedUI);
    } else {
        bootPublicSharedUI();
    }
})(window);
