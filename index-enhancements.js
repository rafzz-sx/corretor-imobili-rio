// ============================================================
//  INDEX ENHANCEMENTS — Leandro Bomfim Imóveis
//  v5.0 — Quiz modal corrigido (z-index + localização livre),
//         anúncio flutuante e barra de urgência refinados
// ============================================================

(function () {
    'use strict';

    let _adsData = [], _adIndex = 0, _adTimer = null, _adEl = null, _adDismissed = false;

    const QUIZ_REGIOES = (window.SITE_CONFIG && window.SITE_CONFIG.regions) || {
        'zona-sul': ['Ipanema', 'Leblon', 'Copacabana', 'Botafogo', 'Flamengo', 'Lagoa', 'Jardim Botânico', 'Gávea', 'Humaitá', 'Laranjeiras', 'Urca', 'São Conrado'],
        'barra-recreio': [
            'Barra da Tijuca', 'Barra Olímpica', 'Recreio dos Bandeirantes',
            'Jacarepaguá', 'Vargem Grande', 'Vargem Pequena',
            'Pedra de Guaratiba', 'Grumari', 'Camorim', 'Taquara', 'Curicica', 'Joá', 'Itanhangá',
        ],
    };

    const LOCATION_SUGGESTIONS = [
        'Ipanema', 'Leblon', 'Copacabana', 'Botafogo', 'Flamengo', 'Lagoa', 'Jardim Botânico', 'Gávea',
        'Barra da Tijuca', 'Barra Olímpica', 'Recreio dos Bandeirantes',
        'Jacarepaguá', 'Vargem Grande', 'Vargem Pequena', 'Pedra de Guaratiba',
        'Grumari', 'Camorim', 'Taquara', 'Curicica',
        'Tijuca', 'Vila Isabel', 'Méier', 'Santa Teresa', 'Glória', 'Catete',
        'Humaitá', 'Laranjeiras', 'Cosme Velho', 'Urca',
        'São Conrado', 'Joá', 'Itanhangá',
        'Zona Sul', 'Barra & Zona Oeste', 'Zona Norte',
    ];

    function escapeHtml(s) {
        if (window.LBHelpers && window.LBHelpers.escapeHtml) return window.LBHelpers.escapeHtml(s);
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function safePageHref(href) {
        const s = String(href || '').trim();
        if (/^javascript:/i.test(s)) return 'imoveis.html';
        if (/^https?:\/\//i.test(s)) return s;
        if (/^[a-z0-9_.-]+\.html(\?.*)?$/i.test(s)) return s;
        if (s.startsWith('/') && !s.startsWith('//')) return s;
        return 'imoveis.html';
    }

    function normTxt(s) {
        return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    }

    function buildWaUrl(msg) {
        if (window.LBHelpers && window.LBHelpers.buildWhatsAppUrl) return window.LBHelpers.buildWhatsAppUrl(msg);
        const num = (window.SITE_CONFIG && window.SITE_CONFIG.whatsappNumber) || '5521981424469';
        return `https://wa.me/${num}?text=${encodeURIComponent(msg)}`;
    }

    function injectAdStyles() {
        if (document.getElementById('_lb-ad-styles')) return;
        const s = document.createElement('style');
        s.id = '_lb-ad-styles';
        s.textContent = `
        #lb-floating-ad {
            position: fixed;
            bottom: calc(5.8rem + env(safe-area-inset-bottom, 0px));
            right: max(1.1rem, env(safe-area-inset-right, 0px));
            width: 278px;
            max-width: calc(100vw - 2rem);
            background: #0f172a;
            border: 1px solid rgba(59,130,246,.35);
            border-radius: 16px;
            overflow: hidden;
            box-shadow: 0 20px 50px rgba(0,0,0,.6);
            z-index: 850;
            transform: translateX(calc(100% + 2rem));
            transition: transform .4s cubic-bezier(.22,1,.36,1), opacity .3s;
            opacity: 0;
        }
        #lb-floating-ad.show { transform: translateX(0); opacity: 1; }
        #lb-floating-ad.hide { transform: translateX(calc(100% + 2rem)); opacity: 0; }
        .lb-ad-image-wrap { position: relative; height: 128px; overflow: hidden; background: #0b1120; }
        .lb-ad-image-wrap img { width:100%;height:100%;object-fit:cover;transition:transform 6s ease; }
        #lb-floating-ad.show .lb-ad-image-wrap img { transform: scale(1.05); }
        .lb-ad-badge {
            position:absolute;top:.6rem;left:.6rem;
            background:linear-gradient(135deg,#3b82f6,#1d4ed8);
            color:#fff;font-size:.65rem;font-weight:700;
            padding:.2rem .65rem;border-radius:99px;letter-spacing:.02em;
        }
        .lb-ad-close {
            position:absolute;top:8px;right:8px;width:30px;height:30px;
            background:rgba(15,23,42,0.88);border:1px solid rgba(255,255,255,0.18);
            border-radius:50%;color:#e2e8f0;font-size:14px;line-height:1;cursor:pointer;
            display:flex;align-items:center;justify-content:center;
            transition:all 0.2s ease;z-index:10;
        }
        .lb-ad-close:hover { background:#ef4444;border-color:#ef4444;color:white; }
        .lb-ad-body { padding:.85rem 1rem; }
        .lb-ad-titulo { font-size:.88rem;font-weight:700;color:#f1f5f9;margin-bottom:.25rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis; }
        .lb-ad-meta { display:flex;align-items:center;gap:.5rem;font-size:.72rem;color:rgba(203,213,225,.65);margin-bottom:.6rem;flex-wrap:wrap; }
        .lb-ad-meta span { display:flex;align-items:center;gap:.2rem; }
        .lb-ad-preco { font-size:1.05rem;font-weight:800;color:#93c5fd;margin-bottom:.65rem;font-family:'Playfair Display',serif; }
        .lb-ad-cta {
            width:100%;padding:.58rem;background:linear-gradient(135deg,#3b82f6,#2563eb);
            color:#fff;border:none;border-radius:10px;font-size:.8rem;font-weight:700;
            cursor:pointer;font-family:inherit;display:flex;align-items:center;
            justify-content:center;gap:.4rem;transition:opacity .2s,transform .15s;
        }
        .lb-ad-cta:hover { opacity:.92;transform:translateY(-1px); }
        .lb-ad-dots { display:flex;justify-content:center;gap:.35rem;padding:.45rem 0 .65rem; }
        .lb-ad-dot { width:5px;height:5px;border-radius:50%;background:rgba(255,255,255,.18);cursor:pointer;transition:all .25s; }
        .lb-ad-dot.active { background:#3b82f6;width:18px;height:5px;border-radius:999px; }
        body.quiz-modal-open #lb-floating-ad,
        body.modal-open #lb-floating-ad { opacity: 0 !important; pointer-events: none !important; }
        @keyframes livePulse { 0%,100%{opacity:1;transform:scale(1);}50%{opacity:.5;transform:scale(1.35);} }
        #lb-urgency-bar {
            position:fixed;top:80px;left:0;right:0;
            background:linear-gradient(90deg,#121c30,#1e2e4a,#121c30);
            border-bottom:1px solid rgba(59,130,246,.24);
            padding:.4rem 2.5rem .4rem 1rem;
            display:flex;align-items:center;justify-content:center;gap:.55rem;
            font-size:.75rem;color:rgba(241,245,249,.86);z-index:95;
            transform:translateY(-110%);transition:transform .4s cubic-bezier(.22,1,.36,1);
            flex-wrap:wrap;text-align:center;line-height:1.4;
        }
        #lb-urgency-bar.show { transform: translateY(0); }
        #lb-urgency-bar strong { color: #93c5fd; }
        #lb-urgency-bar a {
            color:#fff;text-decoration:none;background:rgba(59,130,246,.24);
            border:1px solid rgba(59,130,246,.4);padding:.16rem .65rem;border-radius:99px;
            font-size:.69rem;font-weight:600;white-space:nowrap;transition:background .2s;
        }
        #lb-urgency-bar a:hover { background:rgba(59,130,246,.42); }
        #lb-urgency-close {
            position:absolute;right:.6rem;top:50%;transform:translateY(-50%);
            background:none;border:none;color:rgba(255,255,255,.45);cursor:pointer;font-size:.75rem;padding:.25rem;line-height:1;
        }
        #lb-urgency-close:hover { color:#fff; }
        @media(max-width:768px){
            #lb-urgency-bar{top:60px;font-size:.68rem;padding:.32rem 2.2rem .32rem .7rem;}
        }
        @media(max-width:600px){
            #lb-floating-ad{display:none !important;}
        }
        `;
        document.head.appendChild(s);
    }

    function quizModalOpen() {
        const m = document.getElementById('quiz-modal');
        return m && m.classList.contains('active');
    }

    function buildAdEl(ad) {
        const el = document.createElement('div');
        el.id = 'lb-floating-ad';
        const isTerreno = ad.tipo === 'Terreno';
        const meta = isTerreno
            ? (ad.area ? `<span><i class="fas fa-ruler-combined" style="font-size:.6rem;"></i>${ad.area} m²</span>` : '')
            : `${ad.quartos ? `<span><i class="fas fa-bed" style="font-size:.6rem;"></i>${ad.quartos} qts</span>` : ''}${ad.area ? `<span><i class="fas fa-ruler-combined" style="font-size:.6rem;"></i>${ad.area} m²</span>` : ''}`;
        const tituloEsc = escapeHtml(ad.titulo);
        const bairroEsc = escapeHtml(ad.bairro);
        const badgeEsc = escapeHtml(ad.destaque);
        const fallbackImg = (window.LBHelpers && window.LBHelpers.getImageFallbackDataUri)
            ? window.LBHelpers.getImageFallbackDataUri({ kind: 'property', label: ad.bairro || 'Destaque' })
            : '';
        el.innerHTML = `
            <div class="lb-ad-image-wrap">
                <img src="${escapeHtml(ad.img || fallbackImg)}" alt="${tituloEsc}" loading="lazy" referrerpolicy="no-referrer"
                     onerror="if(window.LBHelpers) window.LBHelpers.applyImageFallback(this,'property','${bairroEsc}')">
                <span class="lb-ad-badge">${badgeEsc}</span>
                <button type="button" class="lb-ad-close" id="lb-ad-close-btn" aria-label="Fechar anúncio">&#10005;</button>
            </div>
            <div class="lb-ad-body">
                <div class="lb-ad-titulo">${tituloEsc}</div>
                <div class="lb-ad-meta">
                    <span><i class="fas fa-map-marker-alt" style="color:#60a5fa;font-size:.6rem;"></i>${bairroEsc}</span>
                    ${meta}
                </div>
                <div class="lb-ad-preco">${escapeHtml(ad.preco)}</div>
                <button type="button" class="lb-ad-cta" id="lb-ad-cta-btn"><i class="fas fa-eye" style="font-size:.75rem;"></i> Ver Imóvel</button>
            </div>
            <div class="lb-ad-dots" id="lb-ad-dots"></div>
        `;
        return el;
    }

    function renderAdDots(total, active) {
        const dots = document.getElementById('lb-ad-dots');
        if (!dots) return;
        dots.innerHTML = Array.from({ length: total }, (_, i) =>
            `<span class="lb-ad-dot ${i === active ? 'active' : ''}" data-i="${i}"></span>`
        ).join('');
        dots.querySelectorAll('.lb-ad-dot').forEach(dot => {
            dot.addEventListener('click', () => showAd(parseInt(dot.dataset.i, 10)));
        });
    }

    function showAd(index) {
        if (_adDismissed || !_adsData.length || quizModalOpen()) return;
        _adIndex = index % _adsData.length;
        const ad = _adsData[_adIndex];
        if (_adEl) { _adEl.remove(); _adEl = null; }
        _adEl = buildAdEl(ad);
        document.body.appendChild(_adEl);
        _adEl.querySelector('#lb-ad-close-btn').addEventListener('click', (e) => { e.stopPropagation(); dismissAd(); });
        _adEl.querySelector('#lb-ad-cta-btn').addEventListener('click', () => {
            window.location.href = ad.id
                ? 'imoveis.html?imovel=' + encodeURIComponent(ad.id)
                : 'imoveis.html?bairro=' + encodeURIComponent(ad.bairro);
        });
        renderAdDots(_adsData.length, _adIndex);
        requestAnimationFrame(() => requestAnimationFrame(() => { if (_adEl) _adEl.classList.add('show'); }));
        clearTimeout(_adTimer);
        _adTimer = setTimeout(rotateAd, 8000);
    }

    function rotateAd() {
        if (_adDismissed || !_adEl || quizModalOpen()) return;
        _adEl.classList.add('hide');
        setTimeout(() => showAd(_adIndex + 1), 450);
    }

    function dismissAd() {
        _adDismissed = true;
        clearTimeout(_adTimer);
        if (_adEl) {
            _adEl.classList.add('hide');
            setTimeout(() => { if (_adEl) { _adEl.remove(); _adEl = null; } }, 450);
        }
        try { sessionStorage.setItem('_lb_ad_dismissed', Date.now().toString()); } catch { }
    }

    function _mapAdData(d) {
        const data = d.data();
        const isTerreno = data.tipo === 'Terreno';
        const priceInfo = window.LBHelpers
            ? window.LBHelpers.formatPropertyPrice(data)
            : { display: Number(data.preco) > 0 ? 'R$ ' + Number(data.preco).toLocaleString('pt-BR') : 'Sob consulta' };
        const badges = window.LBHelpers ? window.LBHelpers.getPropertyBadges(data) : [];
        return {
            id: d.id,
            titulo: data.titulo || 'Imóvel Disponível',
            bairro: data.bairro || 'Rio de Janeiro',
            tipo: data.tipo || 'Apartamento',
            preco: priceInfo.display,
            quartos: data.quartos || 0,
            area: data.area || 0,
            destaque: badges[0] || (isTerreno ? 'Terreno' : (data.destaque ? 'Destaque' : (data.tipo || 'Disponível'))),
            img: data.imagem || '',
        };
    }

    function startAds() {
        const dismissed = sessionStorage.getItem('_lb_ad_dismissed');
        if (dismissed && (Date.now() - parseInt(dismissed, 10)) < 10 * 60 * 1000) return;
        if (typeof firebase === 'undefined' || !firebase.apps || !firebase.apps.length) return;
        try {
            const agora = new Date().toISOString();
            firebase.firestore().collection('imoveis')
                .where('anuncioAtivo', '==', true)
                .limit(20).get()
                .then(snap => {
                    const validos = snap.docs
                        .filter(d => {
                            const data = d.data();
                            if (data.status === 'vendido' || data.status === 'alugado' || data.status === 'oculto') return false;
                            const exp = data.anuncioExpiraEm;
                            if (exp && exp <= agora) return false;
                            return true;
                        })
                        .sort((a, b) => (b.data()?.createdAt?.seconds || 0) - (a.data()?.createdAt?.seconds || 0))
                        .slice(0, 8);

                    if (validos.length > 0) {
                        _adsData = validos.map(_mapAdData);
                        setTimeout(() => showAd(0), 6000);
                    }
                })
                .catch(() => {});
        } catch { }
    }

    function initUrgencyBar() {
        if (sessionStorage.getItem('_lb_bar_dismissed')) return;
        if (typeof firebase === 'undefined' || !firebase.apps || !firebase.apps.length) return;
        firebase.firestore().collection('config').doc('site').get()
            .then(doc => {
                if (!doc.exists) return;
                const ub = doc.data().urgencyBar;
                if (!ub || !ub.ativo) return;
                const texto = ub.texto || 'Novidade no catálogo!';
                const link = safePageHref(ub.link || 'imoveis.html');
                const bairro = ub.bairro || '';
                const bar = document.createElement('div');
                bar.id = 'lb-urgency-bar';
                bar.setAttribute('role', 'status');
                bar.innerHTML = `
                    <span class="lb-live-dot" style="width:6px;height:6px;background:#22c55e;border-radius:50%;box-shadow:0 0 5px #22c55e;flex-shrink:0;animation:livePulse 1.5s infinite;display:inline-block;"></span>
                    <span>${escapeHtml(texto)}${bairro ? ' em <strong>' + escapeHtml(bairro) + '</strong>' : ''}</span>
                    <a href="${escapeHtml(link)}">Ver agora →</a>
                    <button type="button" id="lb-urgency-close" aria-label="Fechar">&#10005;</button>
                `;
                document.body.appendChild(bar);
                document.getElementById('lb-urgency-close').addEventListener('click', () => {
                    bar.classList.remove('show');
                    setTimeout(() => { if (bar.parentNode) bar.remove(); }, 450);
                    sessionStorage.setItem('_lb_bar_dismissed', '1');
                });
                setTimeout(() => bar.classList.add('show'), 1800);
            }).catch(() => {});
    }

    // ══════════════════════════════════════════════════════════
    //  QUIZ — LOCALIZAÇÃO LIVRE + FILTRO REAL + STACKING FIX
    // ══════════════════════════════════════════════════════════
    function detectLocationIntent(rawLoc) {
        const loc = String(rawLoc || '').trim();
        const n = normTxt(loc);
        if (!n) return { raw: '', region: null, bairro: null };

        if (n === 'zona sul' || n.includes('zona sul')) return { raw: loc, region: 'zona-sul', bairro: null };
        if (n.includes('barra') && n.includes('oeste')) return { raw: loc, region: 'barra-recreio', bairro: null };
        if (n === 'zona oeste' || n.includes('zona oeste')) return { raw: loc, region: 'barra-recreio', bairro: null };

        for (const [reg, bairros] of Object.entries(QUIZ_REGIOES)) {
            const exact = bairros.find(b => normTxt(b) === n);
            if (exact) return { raw: loc, region: reg, bairro: exact };
        }
        for (const [reg, bairros] of Object.entries(QUIZ_REGIOES)) {
            const partial = bairros.find(b => normTxt(b).includes(n) || n.includes(normTxt(b)));
            if (partial) return { raw: loc, region: reg, bairro: partial };
        }
        return { raw: loc, region: null, bairro: null };
    }

    function collectQuizFormState() {
        const locRaw = (document.getElementById('quiz-localizacao')?.value || '').trim();
        const locInfo = detectLocationIntent(locRaw);
        const livre = (document.getElementById('quiz-livre')?.value || '').trim();
        const precoEl = document.getElementById('quiz-preco');
        return {
            localizacao: locRaw,
            region: locInfo.region || '',
            bairro: locInfo.bairro || '',
            tipo: (window.quizData && window.quizData.tipo) || '',
            quartos: (window.quizData && window.quizData.quartos) || '',
            preco: precoEl ? precoEl.value : '',
            livre: livre.slice(0, 2000),
        };
    }

    function imovelMatchesQuiz(imo, q) {
        const st = imo.status || 'disponivel';
        if (st === 'vendido' || st === 'alugado' || st === 'oculto') return false;

        const bairro = imo.bairro || '';
        if (q.bairro) {
            if (normTxt(bairro) !== normTxt(q.bairro)) return false;
        } else if (q.region && QUIZ_REGIOES[q.region]) {
            if (!QUIZ_REGIOES[q.region].includes(bairro)) return false;
        } else if (q.localizacao) {
            const blobLoc = normTxt([imo.bairro, imo.titulo, imo.localidade, imo.descricao].join(' '));
            if (!blobLoc.includes(normTxt(q.localizacao))) return false;
        }

        if (q.tipo && String(imo.tipo || '') !== q.tipo) return false;

        if (q.quartos) {
            const nq = parseInt(imo.quartos || 0, 10);
            const need = parseInt(q.quartos, 10);
            if (need === 4) { if (nq < 4) return false; }
            else if (nq !== need) return false;
        }

        if (q.preco) {
            const n = window.LBHelpers ? window.LBHelpers.formatPropertyPrice(imo).numericPrice : parseFloat(imo.preco || 0);
            if (!n) return false;
            if (q.preco === '0-600000' && !(n <= 600000)) return false;
            if (q.preco === '600001-1000000' && !(n > 600000 && n <= 1000000)) return false;
            if (q.preco === '1000001+' && !(n > 1000000)) return false;
        }

        if (q.livre) {
            const blob = normTxt([
                imo.titulo, imo.legenda, imo.bairro, imo.descricao, imo.tipo,
                ...(Array.isArray(imo.diferenciais) ? imo.diferenciais : []),
                ...(Array.isArray(imo.selos) ? imo.selos : []),
            ].join(' '));
            const words = normTxt(q.livre).split(/\s+/).filter(w => w.length > 2);
            if (words.length && !words.every(w => blob.includes(w))) return false;
        }

        return true;
    }

    function wireQuizChips() {
        document.querySelectorAll('.quiz-chip-row').forEach(row => {
            row.querySelectorAll('.quiz-chip').forEach(btn => {
                btn.addEventListener('click', () => {
                    const field = btn.getAttribute('data-quiz-field');
                    const val = btn.getAttribute('data-value') || '';
                    row.querySelectorAll('.quiz-chip').forEach(b => b.classList.remove('quiz-chip-active'));
                    btn.classList.add('quiz-chip-active');
                    if (!window.quizData) window.quizData = {};
                    window.quizData[field] = val;
                });
            });
        });

        const locInput = document.getElementById('quiz-localizacao');
        const suggestEl = document.getElementById('quiz-location-suggestions');
        if (locInput && suggestEl) {
            function renderSuggestions(val) {
                const q = normTxt(val);
                if (!q || q.length < 2) { suggestEl.innerHTML = ''; suggestEl.classList.remove('open'); return; }
                const matches = LOCATION_SUGGESTIONS.filter(s => normTxt(s).includes(q)).slice(0, 6);
                if (!matches.length) { suggestEl.innerHTML = ''; suggestEl.classList.remove('open'); return; }
                suggestEl.innerHTML = matches.map(s => `<div class="quiz-loc-item" tabindex="0">${escapeHtml(s)}</div>`).join('');
                suggestEl.classList.add('open');
                suggestEl.querySelectorAll('.quiz-loc-item').forEach(item => {
                    item.addEventListener('mousedown', (e) => {
                        e.preventDefault();
                        locInput.value = item.textContent;
                        suggestEl.innerHTML = '';
                        suggestEl.classList.remove('open');
                    });
                    item.addEventListener('keydown', (e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            locInput.value = item.textContent;
                            suggestEl.innerHTML = '';
                            suggestEl.classList.remove('open');
                            locInput.focus();
                        }
                    });
                });
            }
            locInput.addEventListener('input', (e) => renderSuggestions(e.target.value));
            locInput.addEventListener('blur', () => setTimeout(() => suggestEl.classList.remove('open'), 150));
            locInput.addEventListener('focus', (e) => renderSuggestions(e.target.value));
        }

        const livre = document.getElementById('quiz-livre');
        const counter = document.getElementById('quiz-livre-count');
        if (livre && counter) {
            livre.addEventListener('input', () => { counter.textContent = livre.value.length; });
        }
    }

    function resetQuizUi() {
        window.quizData = { tipo: '', quartos: '' };
        document.querySelectorAll('.quiz-chip-row').forEach(row => {
            const firstChip = row.querySelector('.quiz-chip');
            const field = firstChip && firstChip.getAttribute('data-quiz-field');
            row.querySelectorAll('.quiz-chip').forEach(b => b.classList.remove('quiz-chip-active'));
            const emptyVal = row.querySelector(`[data-quiz-field="${field}"][data-value=""]`);
            if (emptyVal) emptyVal.classList.add('quiz-chip-active');
        });
        ['quiz-preco', 'quiz-livre', 'quiz-localizacao', 'quiz-nome', 'quiz-whatsapp'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.value = '';
        });
        const counter = document.getElementById('quiz-livre-count');
        if (counter) counter.textContent = '0';
        const sug = document.getElementById('quiz-location-suggestions');
        if (sug) { sug.innerHTML = ''; sug.classList.remove('open'); }
    }

    let _quizKeydownBound = false;
    function bindQuizEscape() {
        if (_quizKeydownBound) return;
        _quizKeydownBound = true;
        document.addEventListener('keydown', (e) => {
            const modal = document.getElementById('quiz-modal');
            if (!modal || !modal.classList.contains('active')) return;
            if (e.key === 'Escape') { e.preventDefault(); window.closeQuizModal(); }
        });
    }

    window.openQuizModal = function () {
        const modal = document.getElementById('quiz-modal');
        if (!modal) {
            window.location.href = 'index.html?quiz=1';
            return;
        }
        // Portal direto no final de document.body: garante topo da árvore de empilhamento
        document.body.appendChild(modal);
        resetQuizUi();
        modal.classList.add('active');
        document.documentElement.classList.add('quiz-modal-open');
        document.body.classList.add('quiz-modal-open');
        window.showQuizStep(1);
        bindQuizEscape();
        requestAnimationFrame(() => {
            const loc = document.getElementById('quiz-localizacao');
            if (loc) loc.focus();
        });
    };

    window.closeQuizModal = function () {
        const modal = document.getElementById('quiz-modal');
        if (modal) modal.classList.remove('active');
        document.documentElement.classList.remove('quiz-modal-open');
        document.body.classList.remove('quiz-modal-open');
        const t = document.getElementById('quiz-submit-text');
        if (t) t.textContent = 'Ver opções compatíveis';
    };

    window.showQuizStep = function (step) {
        document.querySelectorAll('.quiz-step').forEach(el => el.classList.remove('active'));
        const el = document.getElementById('quiz-step-' + step);
        if (el) el.classList.add('active');
        const bar = document.getElementById('quiz-progress-bar');
        if (bar) bar.style.width = (step === 1 ? 35 : (step === 2 ? 72 : 100)) + '%';
    };

    window.submitQuiz = async function (event) {
        event.preventDefault();
        const nome = (document.getElementById('quiz-nome')?.value || '').trim();
        const zap = (document.getElementById('quiz-whatsapp')?.value || '').trim();
        const btnText = document.getElementById('quiz-submit-text');
        const q = collectQuizFormState();

        if (btnText) btnText.textContent = 'Buscando…';

        const db = (typeof firebase !== 'undefined' && firebase.firestore) ? firebase.firestore() : null;
        const localDisplay = q.localizacao || (q.region === 'zona-sul' ? 'Zona Sul' : q.region === 'barra-recreio' ? 'Barra & Zona Oeste' : 'Indiferente');

        async function saveLead(matchesCount) {
            if (!db) return;
            const payload = {
                nome,
                whatsapp: zap,
                regiao_buscada: localDisplay,
                quartos_buscados: q.quartos || '',
                tipo_buscado: q.tipo || '',
                faixa_preco: q.preco || '',
                descricao_livre: q.livre || '',
                matches_count: matchesCount,
                status: 'novo',
                origem: 'quiz_home',
                timestamp: firebase.firestore.FieldValue.serverTimestamp(),
            };
            try {
                await db.collection('leads').add(payload);
            } catch {
                try {
                    await db.collection('leads').add({
                        nome, whatsapp: zap, regiao_buscada: localDisplay,
                        quartos_buscados: q.quartos || '', status: 'novo', origem: 'quiz_home',
                        timestamp: firebase.firestore.FieldValue.serverTimestamp(),
                    });
                } catch { }
            }
        }

        function buildWhatsAppMessage(matchesCount) {
            const lines = [
                'Olá Leandro! Preenchi o perfil de busca no site.',
                `Nome: ${nome}`,
                `Onde busca: ${localDisplay}`,
                q.tipo ? `Tipo: ${q.tipo}` : null,
                q.quartos ? `Quartos: ${q.quartos === '4' ? '4+' : q.quartos}` : null,
                q.preco ? `Faixa de preço: ${q.preco}` : null,
                q.livre ? `Detalhes: ${q.livre}` : null,
                matchesCount === 0
                    ? 'Quero receber opções exclusivas (inclusive fora do catálogo) com esse perfil.'
                    : `Encontrei ${matchesCount} ${matchesCount === 1 ? 'opção' : 'opções'} no catálogo e gostaria de conversar sobre as melhores.`,
            ].filter(Boolean);
            return lines.join('\n');
        }

        function applyPrefsToSession(matchesCount) {
            const prefs = {
                region: q.region || null,
                bairro: q.bairro || null,
                quartos: q.quartos || '',
                tipo: q.tipo || '',
                preco: q.preco || '',
                busca: (!q.bairro && !q.region && q.localizacao) ? q.localizacao : (q.livre || ''),
                fromQuiz: true,
                matchesCount,
            };
            try { sessionStorage.setItem('_lb_quiz_prefs', JSON.stringify(prefs)); } catch { }
        }

        if (!db) {
            window.open(buildWaUrl(buildWhatsAppMessage(0)), '_blank', 'noopener,noreferrer');
            window.closeQuizModal();
            return;
        }

        try {
            const snap = await db.collection('imoveis').get();
            const imoveis = snap.docs.map(d => ({ id: d.id, ...d.data() }));
            const match = imoveis.filter(i => imovelMatchesQuiz(i, q));

            await saveLead(match.length);

            if (match.length > 0) {
                applyPrefsToSession(match.length);
                const plural = match.length === 1 ? 'imóvel alinhado' : 'imóveis alinhados';
                document.getElementById('quiz-success-title').textContent = 'Encontramos opções para você!';
                document.getElementById('quiz-success-msg').textContent =
                    `Há ${match.length} ${plural} ao seu perfil. Abrindo o catálogo filtrado…`;
                window.showQuizStep(3);
                const go = document.getElementById('quiz-go-imoveis');
                const jump = () => { window.location.href = 'imoveis.html'; };
                if (go) go.onclick = jump;
                setTimeout(jump, 1800);
            } else {
                window.open(buildWaUrl(buildWhatsAppMessage(0)), '_blank', 'noopener,noreferrer');
                window.closeQuizModal();
            }
        } catch {
            window.open(buildWaUrl(buildWhatsAppMessage(0)), '_blank', 'noopener,noreferrer');
            window.closeQuizModal();
        }

        if (btnText) btnText.textContent = 'Ver opções compatíveis';
    };

    function initHeroSearch() {
        const form = document.getElementById('hero-search-form');
        if (!form) return;
        form.addEventListener('submit', (e) => {
            e.preventDefault();
            const locVal = document.getElementById('hero-search-region')?.value || '';
            const tipoVal = document.getElementById('hero-search-tipo')?.value || '';
            const precoVal = document.getElementById('hero-search-preco')?.value || '';
            const params = new URLSearchParams();
            if (locVal.startsWith('region:')) params.set('region', locVal.slice(7));
            else if (locVal.startsWith('bairro:')) params.set('bairro', locVal.slice(7));
            if (tipoVal) params.set('tipo', tipoVal);
            if (precoVal) params.set('preco', precoVal);
            const qs = params.toString();
            window.location.href = qs ? `imoveis.html?${qs}` : 'imoveis.html';
        });
    }

    function initPurchaseSimulator() {
        const valInput = document.getElementById('sim-valor');
        const entInput = document.getElementById('sim-entrada');
        const przInput = document.getElementById('sim-prazo');
        if (!valInput || !entInput || !przInput) return;

        const fmt = (n) => 'R$ ' + Math.round(n).toLocaleString('pt-BR');

        function updateSim() {
            const valor = parseFloat(valInput.value) || 1200000;
            const entradaPct = parseFloat(entInput.value) || 25;
            const anos = parseInt(przInput.value, 10) || 30;
            const entrada = valor * (entradaPct / 100);
            const financiado = Math.max(0, valor - entrada);
            const meses = anos * 12;
            const taxaMes = 0.105 / 12; // 10,5% a.a. referencial
            const fator = Math.pow(1 + taxaMes, meses);
            const parcela = financiado > 0 ? (financiado * (taxaMes * fator) / (fator - 1)) : 0;

            const setT = (id, t) => { const el = document.getElementById(id); if (el) el.textContent = t; };
            setT('sim-valor-display', fmt(valor));
            setT('sim-entrada-pct', `${entradaPct}%`);
            setT('sim-entrada-display', fmt(entrada));
            setT('sim-prazo-display', `${anos} anos`);
            setT('sim-parcela-display', `${fmt(parcela)}/mês`);
            setT('sim-financiado-display', fmt(financiado));
            setT('sim-entrada-res', fmt(entrada));

            const waBtn = document.getElementById('sim-wa-cta');
            if (waBtn) {
                const msg = [
                    'Olá Leandro! Fiz uma simulação no site e quero ver imóveis nessa faixa:',
                    `• Valor estimado: ${fmt(valor)}`,
                    `• Entrada planejada: ${fmt(entrada)} (${entradaPct}%)`,
                    `• Prazo: ${anos} anos (parcela estimada: ${fmt(parcela)}/mês)`,
                    'Quais opções você me indica?',
                ].join('\n');
                waBtn.href = buildWaUrl(msg);
                waBtn.onclick = () => {
                    if (typeof window.trackEvent === 'function') window.trackEvent('simulator_whatsapp_click', { valor, entradaPct, anos });
                };
            }

            const catBtn = document.getElementById('sim-catalog-cta');
            if (catBtn) {
                const faixa = valor <= 600000 ? '0-600000' : (valor <= 1000000 ? '600001-1000000' : '1000001+');
                catBtn.href = `imoveis.html?preco=${encodeURIComponent(faixa)}`;
            }
        }

        [valInput, entInput, przInput].forEach(inp => inp.addEventListener('input', updateSim));
        updateSim();
    }

    function initQuickAsk() {
        const form = document.getElementById('quick-ask-form');
        const input = document.getElementById('quick-ask-input');
        const chips = document.querySelectorAll('#quick-ask-chips .quick-ask-chip');
        if (!form || !input) return;

        chips.forEach(chip => {
            chip.addEventListener('click', () => {
                chips.forEach(c => c.classList.remove('active'));
                chip.classList.add('active');
                input.value = chip.dataset.msg || chip.textContent.trim();
                input.focus();
            });
        });

        form.addEventListener('submit', (e) => {
            e.preventDefault();
            const txt = (input.value || '').trim();
            const msg = txt
                ? `Olá Leandro! Vim pelo site:\n${txt}`
                : 'Olá Leandro! Vim pelo site e gostaria de conversar sobre imóveis no Rio de Janeiro.';
            if (typeof window.trackEvent === 'function') window.trackEvent('quick_ask_whatsapp', { preview: txt.slice(0, 80) });
            window.open(buildWaUrl(msg), '_blank', 'noopener,noreferrer');
        });
    }

    function init() {
        injectAdStyles();
        initUrgencyBar();
        wireQuizChips();
        initHeroSearch();
        initPurchaseSimulator();
        initQuickAsk();
        const to2 = document.getElementById('quiz-to-step2');
        if (to2) to2.addEventListener('click', () => window.showQuizStep(2));
        const back = document.getElementById('quiz-back-1');
        if (back) back.addEventListener('click', () => window.showQuizStep(1));
        startAds();

        // Permite abrir quiz diretamente via index.html?quiz=1
        try {
            const params = new URLSearchParams(window.location.search);
            if (params.get('quiz') === '1' && document.getElementById('quiz-modal')) {
                setTimeout(() => window.openQuizModal(), 250);
            }
        } catch { }
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
