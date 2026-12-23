// ============================================================
//  ADMIN.JS v3.1 — Leandro Imóveis
// ============================================================


let auth, db;
function initFirebase() {
    try {
        if (typeof firebase === 'undefined' || !firebase.apps.length) { return false; }
        auth = firebase.auth();
        db = firebase.firestore();
        if (window._secureLog) window._secureLog('✅ Firebase admin pronto');
        return true;
    } catch (e) { return false; }
}

let currentUser = null, imoveisData = [], lixeiraData = [], visitasData = [], deleteId = null;
const SESSION_DURATION_MS = 8 * 60 * 60 * 1000; // 8 horas
const SESSION_KEY = '_lb_session_start';
/** Administradores autenticados têm acesso de gestão */
const CEO_SEC_SESSION_KEY = '_lb_ceo_security_unlock_v1';
let sessionTimer = null;

function isCeoUser() {
    return !!currentUser;
}

function escHtml(str) {
    if (str == null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function applyRoleNavVisibility() {
    document.querySelectorAll('.nav-item[data-section="seguranca"]').forEach(el => {
        el.style.display = isCeoUser() ? '' : 'none';
    });
}

function openCeoSecurityGateIfNeeded() {
    return new Promise(resolve => {
        if (!isCeoUser()) { resolve(false); return; }
        if (sessionStorage.getItem(CEO_SEC_SESSION_KEY) === '1') { resolve(true); return; }
        const pw = window.prompt('Confirme a senha da conta Firebase (gestor) para abrir Segurança & IP:');
        if (pw == null || pw === '') { resolve(false); return; }
        if (!auth || !currentUser || !currentUser.email) { resolve(false); return; }
        const cred = firebase.auth.EmailAuthProvider.credential(currentUser.email, pw);
        currentUser.reauthenticateWithCredential(cred).then(() => {
            sessionStorage.setItem(CEO_SEC_SESSION_KEY, '1');
            showToast('Área de segurança desbloqueada neste navegador.', 'success');
            resolve(true);
        }).catch(() => {
            showToast('Senha incorreta ou conta não usa e-mail/senha.', 'error');
            resolve(false);
        });
    });
}

// ========== AUTENTICAÇÃO ==========
function setupAuthListener() {
    auth.onAuthStateChanged(async user => {
        if (user) {
            // Verifica se a sessão expirou
            const sessionStart = localStorage.getItem(SESSION_KEY);
            const now = Date.now();
            if (sessionStart && (now - parseInt(sessionStart)) > SESSION_DURATION_MS) {

                localStorage.removeItem(SESSION_KEY);
                auth.signOut();
                return;
            }
            currentUser = user;
            const isNewSession = !sessionStart;
            if (!sessionStart) localStorage.setItem(SESSION_KEY, now.toString());
            startSessionTimer();
            showAdminPanel();
            loadDashboard();
            // Solicita push silenciosamente se já não solicitou
            setTimeout(() => {
                if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
                    Notification.requestPermission().then(p => {
                        if (p === 'granted') showToast('🔔 Notificações push ativadas!', 'success');
                    }).catch(() => { });
                }
            }, 3000);

            // Registra login no histórico apenas em novas sessões
            if (isNewSession) {
                await registrarLoginHistorico(user);
            }
        } else {
            clearSessionTimer();
            showLoginScreen();
        }
    });
}

// ── Coleta informações ricas do dispositivo para o histórico ──
async function coletarInfoDispositivo() {
    const ua = navigator.userAgent || '';
    const info = {
        ua,
        browser: detectBrowser(ua),
        browserVer: detectBrowserVersion(ua),
        os: detectOS(ua),
        device: detectDevice(ua),
        language: navigator.language || '—',
        languages: (navigator.languages || []).join(', ') || '—',
        screenW: screen.width,
        screenH: screen.height,
        screenDepth: screen.colorDepth ? screen.colorDepth + ' bits' : '—',
        viewport: window.innerWidth + '×' + window.innerHeight,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || '—',
        timezoneOffset: new Date().getTimezoneOffset() + ' min',
        platform: navigator.platform || '—',
        cookiesEnabled: navigator.cookieEnabled,
        onLine: navigator.onLine,
        cores: navigator.hardwareConcurrency || '—',
        ram: navigator.deviceMemory ? navigator.deviceMemory + ' GB' : '—',
        touchPoints: navigator.maxTouchPoints || 0,
        doNotTrack: navigator.doNotTrack === '1' ? 'Ativado' : 'Desativado',
        connectionType: '—',
        connectionSpeed: '—',
        ip: '—',
        cidade: '—', regiao: '—', pais: '—', paisCode: '—',
        isp: '—', asn: '—', org: '—',
        isVPN: '—', isProxy: '—', isMobile: '—', isHosting: '—',
        vpnSummary: '—',
        lat: '—', lon: '—', cep: '—',
        riskScore: 0,
        mac: 'Indisponível — bloqueado pelo navegador por segurança',
    };

    // Tipo de conexão (Network Info API)
    try {
        const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
        if (conn) {
            info.connectionType = conn.effectiveType || conn.type || '—';
            info.connectionSpeed = conn.downlink ? conn.downlink + ' Mbps' : '—';
        }
    } catch (_) { }

    // IP via ipify
    try {
        const r = await fetch('https://api.ipify.org?format=json');
        const d = await r.json();
        info.ip = d.ip || '—';
    } catch (_) { info.ip = '—'; }

    // Geolocalização + ISP + ASN + VPN/Proxy via ip-api.com
    if (info.ip !== '—') {
        try {
            const fields = 'status,message,country,countryCode,region,regionName,city,zip,lat,lon,timezone,isp,org,as,asname,mobile,proxy,hosting,query';
            const r2 = await fetch('https://ip-api.com/json/' + info.ip + '?fields=' + fields);
            const d2 = await r2.json();
            if (d2.status === 'success') {
                info.cidade = d2.city || '—';
                info.regiao = d2.regionName || d2.region || '—';
                info.pais = d2.country || '—';
                info.paisCode = d2.countryCode || '—';
                info.isp = d2.isp || '—';
                info.asn = d2.as || '—';
                info.org = d2.org || '—';
                info.lat = d2.lat || '—';
                info.lon = d2.lon || '—';
                info.cep = d2.zip || '—';
                info.isMobile = d2.mobile ? '⚠️ Rede móvel' : '✅ Não';
                info.isProxy = d2.proxy ? '🔴 SIM' : '✅ Não detectado';
                info.isHosting = d2.hosting ? '⚠️ SIM (data center)' : '✅ Não';
                info.isVPN = d2.proxy ? '🔴 Possível VPN/Proxy' : '✅ Não detectado';
                info.vpnSummary = (!d2.proxy && !d2.hosting)
                    ? '✅ Sem proxy/hosting (ip-api)'
                    : [d2.proxy ? '🔴 Proxy/VPN' : null, d2.hosting ? '⚠️ Datacenter / hosting' : null].filter(Boolean).join(' · ');
                // Score de risco automático
                let risk = 0;
                if (d2.proxy) risk += 50;
                if (d2.hosting) risk += 25;
                if (d2.mobile) risk += 5;
                info.riskScore = risk;
            }
        } catch (_) { }
        // Fallback ipapi.co
        if (info.isp === '—') {
            try {
                const r3 = await fetch('https://ipapi.co/' + info.ip + '/json/');
                const d3 = await r3.json();
                if (!d3.error) {
                    info.cidade = info.cidade !== '—' ? info.cidade : (d3.city || '—');
                    info.regiao = info.regiao !== '—' ? info.regiao : (d3.region || '—');
                    info.pais = info.pais !== '—' ? info.pais : (d3.country_name || '—');
                    info.isp = info.isp !== '—' ? info.isp : (d3.org || '—');
                    info.asn = info.asn !== '—' ? info.asn : (d3.asn || '—');
                }
            } catch (_) { }
        }
    }
    return info;
}

function detectBrowser(ua) {
    if (!ua) return 'Desconhecido';
    if (/Edg\//i.test(ua)) return 'Microsoft Edge';
    if (/OPR\//i.test(ua) || /Opera\//i.test(ua)) return 'Opera';
    if (/YaBrowser\//i.test(ua)) return 'Yandex Browser';
    if (/SamsungBrowser\//i.test(ua)) return 'Samsung Internet';
    if (/UCBrowser\//i.test(ua)) return 'UC Browser';
    if (/Brave\//i.test(ua)) return 'Brave';
    if (/Vivaldi\//i.test(ua)) return 'Vivaldi';
    if (/Chrome\/[0-9]/i.test(ua)) return 'Google Chrome';
    if (/Firefox\/[0-9]/i.test(ua)) return 'Mozilla Firefox';
    if (/Safari\//i.test(ua) && !/Chrome/i.test(ua)) return 'Apple Safari';
    if (/MSIE|Trident\//i.test(ua)) return 'Internet Explorer';
    return 'Outro';
}

function detectBrowserVersion(ua) {
    if (!ua) return '';
    let m;
    if ((m = ua.match(/Edg\/([0-9.]+)/i))) return 'v' + m[1].split('.')[0];
    if ((m = ua.match(/OPR\/([0-9.]+)/i))) return 'v' + m[1].split('.')[0];
    if ((m = ua.match(/SamsungBrowser\/([0-9.]+)/i))) return 'v' + m[1].split('.')[0];
    if ((m = ua.match(/Chrome\/([0-9.]+)/i))) return 'v' + m[1].split('.')[0];
    if ((m = ua.match(/Firefox\/([0-9.]+)/i))) return 'v' + m[1].split('.')[0];
    if ((m = ua.match(/Version\/([0-9.]+).*Safari/i))) return 'v' + m[1].split('.')[0];
    return '';
}

function detectOS(ua) {
    if (!ua) return 'Desconhecido';
    if (/Windows NT 10/i.test(ua)) return 'Windows 10/11';
    if (/Windows NT 6\.3/i.test(ua)) return 'Windows 8.1';
    if (/Windows NT 6\.1/i.test(ua)) return 'Windows 7';
    if (/Windows/i.test(ua)) return 'Windows';
    if (/iPhone/i.test(ua)) return 'iOS (iPhone)';
    if (/iPad/i.test(ua)) return 'iPadOS';
    if (/Mac OS X/i.test(ua)) return 'macOS';
    if (/Android/i.test(ua)) return 'Android';
    if (/Linux/i.test(ua)) return 'Linux';
    if (/CrOS/i.test(ua)) return 'Chrome OS';
    return 'Outro';
}

function detectDevice(ua) {
    if (!ua) return 'Desktop';
    if (/iPad/i.test(ua)) return 'Tablet';
    if (/Mobi|Android|iPhone/i.test(ua)) return 'Smartphone';
    if (/Smart-TV|SmartTV|TV/i.test(ua)) return 'Smart TV';
    return 'Desktop/Notebook';
}

async function registrarLoginHistorico(user) {
    if (!db) return;
    try {
        const info = await coletarInfoDispositivo();
        const sessionStart = parseInt(localStorage.getItem(SESSION_KEY) || Date.now());
        const sessionExpires = sessionStart + SESSION_DURATION_MS;
        const loginId = user.uid + '_' + sessionStart;
        await db.collection('login_historico').doc(loginId).set({
            uid: user.uid,
            email: user.email,
            loginAt: firebase.firestore.Timestamp.fromMillis(sessionStart),
            expiresAt: firebase.firestore.Timestamp.fromMillis(sessionExpires),
            loginAtStr: new Date(sessionStart).toLocaleString('pt-BR'),
            expiresAtStr: new Date(sessionExpires).toLocaleString('pt-BR'),
            sessionId: loginId,
            status: 'ativo',
            ...info,
        });

    } catch (e) { }
}

// Marca sessão como encerrada no Firestore ao fazer logout
async function encerrarSessaoHistorico() {
    if (!db || !currentUser) return;
    try {
        const sessionStart = localStorage.getItem(SESSION_KEY);
        if (!sessionStart) return;
        const loginId = currentUser.uid + '_' + sessionStart;
        await db.collection('login_historico').doc(loginId).update({
            status: 'encerrado',
            logoutAt: firebase.firestore.FieldValue.serverTimestamp(),
            logoutAtStr: new Date().toLocaleString('pt-BR'),
        });
    } catch (_) { }
}

function startSessionTimer() {
    clearSessionTimer();
    const sessionStart = parseInt(localStorage.getItem(SESSION_KEY) || Date.now());
    const elapsed = Date.now() - sessionStart;
    const remaining = SESSION_DURATION_MS - elapsed;
    if (remaining <= 0) { auth.signOut(); return; }
    // Avisa 5 min antes de expirar
    const warnAt = remaining - 5 * 60 * 1000;
    if (warnAt > 0) {
        setTimeout(() => showToast('⚠️ Sessão expira em 5 minutos', 'warning'), warnAt);
    }
    sessionTimer = setTimeout(() => {
        showToast('Sessão expirada por segurança. Faça login novamente.', 'error');
        setTimeout(() => {
            encerrarSessaoHistorico().finally(() => {
                localStorage.removeItem(SESSION_KEY);
                auth.signOut();
            });
        }, 2500);
    }, remaining);
}

function clearSessionTimer() { if (sessionTimer) { clearTimeout(sessionTimer); sessionTimer = null; } }

// ── Rate limit local: bloqueia após 5 falhas por 60s ──
const _LOGIN_ATTEMPTS_KEY = '_lb_login_attempts';
const _LOGIN_BLOCK_KEY = '_lb_login_block';
const _LOGIN_MAX_ATTEMPTS = 5;
const _LOGIN_BLOCK_MS = 60 * 1000; // 60 segundos

// Usa localStorage para que o bloqueio persista mesmo ao fechar e reabrir a aba
function _getLoginAttempts() { return parseInt(localStorage.getItem(_LOGIN_ATTEMPTS_KEY) || '0'); }
function _incLoginAttempts() { localStorage.setItem(_LOGIN_ATTEMPTS_KEY, _getLoginAttempts() + 1); }
function _resetLoginAttempts() { localStorage.removeItem(_LOGIN_ATTEMPTS_KEY); localStorage.removeItem(_LOGIN_BLOCK_KEY); }
function _blockLogin() { localStorage.setItem(_LOGIN_BLOCK_KEY, Date.now().toString()); }
function _isLoginBlocked() {
    const blockedAt = parseInt(localStorage.getItem(_LOGIN_BLOCK_KEY) || '0');
    if (!blockedAt) return false;
    if (Date.now() - blockedAt > _LOGIN_BLOCK_MS) { _resetLoginAttempts(); return false; }
    return true;
}
function _blockSecondsLeft() {
    const blockedAt = parseInt(localStorage.getItem(_LOGIN_BLOCK_KEY) || '0');
    return Math.ceil((_LOGIN_BLOCK_MS - (Date.now() - blockedAt)) / 1000);
}

function setupLoginForm() {
    const form = document.getElementById('login-form');
    if (!form) return;
    form.addEventListener('submit', async e => {
        e.preventDefault();
        const email = document.getElementById('login-email').value.trim();
        const password = document.getElementById('login-senha').value;
        const errorDiv = document.getElementById('login-error');
        const btn = form.querySelector('.btn-login');

        // Verificar bloqueio por tentativas excessivas
        if (_isLoginBlocked()) {
            const secs = _blockSecondsLeft();
            errorDiv.textContent = `🔒 Acesso bloqueado. Aguarde ${secs}s para tentar novamente.`;
            // Atualiza o contador a cada segundo
            if (!btn._countdownInterval) {
                btn._countdownInterval = setInterval(() => {
                    if (!_isLoginBlocked()) {
                        clearInterval(btn._countdownInterval);
                        btn._countdownInterval = null;
                        errorDiv.textContent = '';
                        btn.disabled = false;
                        btn.innerHTML = '<i class="fas fa-sign-in-alt"></i><span>Entrar</span>';
                    } else {
                        errorDiv.textContent = `🔒 Acesso bloqueado. Aguarde ${_blockSecondsLeft()}s para tentar novamente.`;
                    }
                }, 1000);
            }
            return;
        }
        if (!email || !password) { errorDiv.textContent = 'Preencha email e senha'; return; }

        btn.innerHTML = '<span class="loading"></span>'; btn.disabled = true;
        try {
            await auth.signInWithEmailAndPassword(email, password);
            _resetLoginAttempts();
            errorDiv.textContent = '';
        } catch (err) {
            _incLoginAttempts();
            const attempts = _getLoginAttempts();
            if (attempts >= _LOGIN_MAX_ATTEMPTS) {
                _blockLogin();
                errorDiv.textContent = `Conta bloqueada por ${_LOGIN_BLOCK_MS / 1000}s por segurança.`;
            } else {
                const msgs = { 'auth/invalid-credential': 'Email ou senha incorretos.', 'auth/user-not-found': 'Usuário não encontrado.', 'auth/wrong-password': 'Senha incorreta.', 'auth/invalid-email': 'Email inválido.', 'auth/too-many-requests': 'Muitas tentativas. Tente mais tarde.' };
                const remaining = _LOGIN_MAX_ATTEMPTS - attempts;
                errorDiv.textContent = (msgs[err.code] || 'Erro ao entrar.') + (remaining <= 2 ? ` (${remaining} tentativa${remaining > 1 ? 's' : ''} restante${remaining > 1 ? 's' : ''})` : '');
            }
            btn.innerHTML = '<i class="fas fa-sign-in-alt"></i><span>Entrar</span>'; btn.disabled = false;
        }
    });
}

function logout() {
    encerrarSessaoHistorico().finally(() => {
        localStorage.removeItem(SESSION_KEY);
        clearSessionTimer();
        auth.signOut().then(() => showToast('Sessão encerrada.'));
    });
}

function togglePassword(id) {
    const input = document.getElementById(id); if (!input) return;
    input.type = input.type === 'password' ? 'text' : 'password';
    const icon = input.parentElement.querySelector('.toggle-password i');
    if (icon) icon.className = input.type === 'password' ? 'fas fa-eye' : 'fas fa-eye-slash';
}

// ========== NAVEGAÇÃO ==========
function showLoginScreen() { document.getElementById('login-screen').style.display = 'flex'; document.getElementById('admin-panel').style.display = 'none'; }
function showAdminPanel() {
    document.getElementById('login-screen').style.display = 'none'; document.getElementById('admin-panel').style.display = 'flex';
    const el = document.getElementById('user-email'); if (el && currentUser) el.textContent = currentUser.email;
    applyRoleNavVisibility();
}

function showSection(name) {
    const activeSec = document.querySelector('.admin-section.active')?.id;
    if (activeSec === 'section-adicionar' && name !== 'adicionar' && window._lbFormDirty) {
        if (!confirm('Você tem alterações não salvas no formulário de imóvel. Deseja sair e descartá-las?')) {
            return;
        }
        if (typeof clearFormDirty === 'function') clearFormDirty();
    }
    document.querySelectorAll('.admin-section').forEach(s => s.classList.remove('active'));
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
    const section = document.getElementById('section-' + name); if (section) section.classList.add('active');
    const nav = document.querySelector('.nav-item[data-section="' + name + '"]'); if (nav) nav.classList.add('active');
    const titles = { dashboard: 'Dashboard', imoveis: 'Gerenciar Imóveis', adicionar: document.getElementById('imovel-id')?.value ? 'Editar Imóvel' : 'Adicionar Imóvel', lixeira: 'Lixeira', analytics: 'Analytics', visitas: 'Relatório de Visitas', configuracoes: 'Configurações', seguranca: 'Segurança & Logins', site: 'Configurações do Site', saude: 'Saúde do Sistema', perfil: 'Perfil de Visitante', 'chat-logs': 'Logs do Assistente Virtual', banner: 'Banner Promocional', crm: 'CRM / Leads' };
    document.getElementById('page-title').textContent = titles[name] || 'Painel';
    if (name === 'dashboard') loadDashboard();
    else if (name === 'imoveis') { updateQuickPillsCounts(); applyImoveisFilter(); updateBairroFilter(imoveisData); }
    else if (name === 'adicionar') { updateBairrosDatalist(); if (typeof renderLivePreview === 'function') renderLivePreview(); }
    else if (name === 'lixeira') renderLixeiraTable(lixeiraData);
    else if (name === 'analytics') loadAnalytics();
    else if (name === 'visitas') loadVisitas();
    else if (name === 'site') loadSiteConfig();
    else if (name === 'saude') loadSaudeSistema();
    else if (name === 'perfil') loadPerfilVisitante();
    else if (name === 'configuracoes') loadConfiguracoes();
    else if (name === 'crm') carregarLeads();
    else if (name === 'chat-logs') { loadChatLogs(); return; }
    else if (name === 'banner') { loadBannerConfig(); return; }
    else if (name === 'seguranca') {
        if (!isCeoUser()) {
            showToast('Área exclusiva do gestor (CEO).', 'error');
            showSection('dashboard');
            return;
        }
        openCeoSecurityGateIfNeeded().then(ok => {
            if (!ok) {
                showSection('dashboard');
                return;
            }
            loadSeguranca().then(() => {
                carregarIPSessaoAtual();
                appendCeoVpnMonitorSection();
            });
        });
        return;
    }
    else stopSessaoCountdown();
}

function novoImovel() {
    if (window._lbFormDirty && document.querySelector('.admin-section.active')?.id === 'section-adicionar') {
        if (!confirm('Descartar as alterações atuais e iniciar um novo imóvel?')) return;
    }
    resetForm();
    showSection('adicionar');
}

function openImoveisFiltered(quickFilter) {
    showSection('imoveis');
    setImoveisQuickFilter(quickFilter || '');
}

function updateDashGreeting() {
    const h = new Date().getHours();
    const saud = h < 12 ? 'Bom dia' : (h < 18 ? 'Boa tarde' : 'Boa noite');
    setEl('dash-greeting-title', `${saud}, Leandro`);
}

function toggleSidebarCollapse() {
    document.body.classList.toggle('sidebar-collapsed');
    try {
        localStorage.setItem('_lb_adm_sidebar_collapsed', document.body.classList.contains('sidebar-collapsed') ? '1' : '0');
    } catch { }
}

function computePropertyQuality(imo) {
    if (!imo) return { score: 0, missing: ['Preencha o formulário'] };
    const checks = [
        { ok: !!(imo.titulo && String(imo.titulo).trim().length >= 8), pts: 15, label: 'Título descritivo' },
        { ok: !!(imo.bairro && String(imo.bairro).trim()), pts: 10, label: 'Bairro' },
        { ok: !!(imo.imagem && String(imo.imagem).trim()), pts: 20, label: 'Foto de capa' },
        { ok: Array.isArray(imo.fotos) && imo.fotos.filter(Boolean).length >= 3, pts: 15, label: '3+ fotos na galeria' },
        { ok: !!(imo.legenda || (imo.descricao && String(imo.descricao).trim().length >= 40)), pts: 15, label: 'Legenda ou descrição' },
        { ok: !!(window.LBHelpers ? window.LBHelpers.formatPropertyPrice(imo).hasPrice : Number(imo.preco) > 0), pts: 10, label: 'Preço ou texto livre' },
        { ok: !!(Number(imo.area) > 0), pts: 5, label: 'Metragem (m²)' },
        { ok: Array.isArray(imo.diferenciais) && imo.diferenciais.length >= 2, pts: 10, label: 'Diferenciais (2+ tags)' },
    ];
    let score = 0;
    const missing = [];
    checks.forEach(c => {
        if (c.ok) score += c.pts;
        else missing.push(c.label);
    });
    return { score, missing };
}

function renderCatalogQualityRadar() {
    const container = document.getElementById('dash-quality-alerts');
    const pill = document.getElementById('dash-catalog-score-pill');
    if (!container) return;

    const ativos = imoveisData.filter(i => i.status !== 'vendido' && i.status !== 'alugado' && i.status !== 'oculto');
    if (!ativos.length) {
        if (pill) pill.textContent = '—';
        container.innerHTML = '<p class="empty-message">Cadastre imóveis para acompanhar a qualidade do catálogo.</p>';
        return;
    }

    const scores = ativos.map(i => ({ imo: i, q: computePropertyQuality(i) }));
    const avg = Math.round(scores.reduce((s, x) => s + x.q.score, 0) / scores.length);
    if (pill) {
        pill.textContent = `Média ${avg}%`;
        pill.style.background = avg >= 80 ? 'var(--green-soft)' : (avg >= 55 ? 'var(--amber-soft)' : 'var(--red-soft)');
        pill.style.color = avg >= 80 ? 'var(--green)' : (avg >= 55 ? 'var(--amber)' : 'var(--red)');
    }

    const agora = new Date().toISOString();
    const alerts = [];
    ativos.forEach(i => {
        if (!i.imagem) alerts.push({ id: i.id, title: i.titulo || 'Sem título', msg: 'Sem foto de capa — prejudica cliques no catálogo', btn: 'Adicionar foto' });
        else if (i.anuncioAtivo && i.anuncioExpiraEm && i.anuncioExpiraEm <= agora) alerts.push({ id: i.id, title: i.titulo, msg: 'Anúncio flutuante expirado', btn: 'Renovar' });
        else if (!i.descricao && !i.legenda) alerts.push({ id: i.id, title: i.titulo, msg: 'Sem legenda nem descrição', btn: 'Completar' });
    });

    if (!alerts.length) {
        const lowest = scores.filter(s => s.q.score < 85).sort((a, b) => a.q.score - b.q.score).slice(0, 3);
        if (!lowest.length) {
            container.innerHTML = `<div class="ops-item"><div class="ops-item-info"><strong style="color:var(--green);">Catálogo excelente!</strong><span>Todos os ${ativos.length} imóveis ativos estão bem completos.</span></div></div>`;
            return;
        }
        container.innerHTML = lowest.map(({ imo, q }) => `
            <div class="ops-item">
                <div class="ops-item-info">
                    <strong>${escHtml(imo.titulo || 'Sem título')} (${q.score}%)</strong>
                    <span>Falta: ${escHtml(q.missing.slice(0, 2).join(', '))}</span>
                </div>
                <div class="ops-item-actions">
                    <button type="button" class="ops-mini-btn ops-mini-btn--warn" onclick="editImovel('${escHtml(imo.id)}')">Melhorar</button>
                </div>
            </div>
        `).join('');
        return;
    }

    container.innerHTML = alerts.slice(0, 4).map(a => `
        <div class="ops-item">
            <div class="ops-item-info">
                <strong>${escHtml(a.title)}</strong>
                <span>${escHtml(a.msg)}</span>
            </div>
            <div class="ops-item-actions">
                <button type="button" class="ops-mini-btn ops-mini-btn--warn" onclick="editImovel('${escHtml(a.id)}')">${escHtml(a.btn)}</button>
            </div>
        </div>
    `).join('');
}

function renderDashboardHotLeads(leads) {
    const container = document.getElementById('dash-hot-leads');
    const novos = (leads || []).filter(l => (l.status || 'novo') === 'novo');
    setEl('dash-leads-novos', novos.length);
    if (!container) return;

    if (!novos.length) {
        container.innerHTML = `<div class="ops-item"><div class="ops-item-info"><strong style="color:var(--green);">Tudo em dia!</strong><span>Nenhum lead novo aguardando primeira resposta.</span></div><a href="#" onclick="showSection('crm');return false;" class="ops-mini-btn">Ver CRM</a></div>`;
        return;
    }

    container.innerHTML = novos.slice(0, 4).map(l => {
        const phoneDigits = String(l.whatsapp || '').replace(/\D/g, '');
        const waHref = `https://wa.me/${phoneDigits.startsWith('55') ? phoneDigits : '55' + phoneDigits}?text=${encodeURIComponent(`Olá ${l.nome || ''}! Aqui é o Leandro Bomfim. Recebi seu contato pelo site sobre ${l.regiao_buscada || 'imóveis no Rio'} e já separei opções para conversarmos.`)}`;
        return `
            <div class="ops-item">
                <div class="ops-item-info">
                    <strong>${escHtml(l.nome || 'Contato sem nome')}</strong>
                    <span>${escHtml(l.regiao_buscada || 'Interesse geral')}${l.whatsapp ? ' · ' + escHtml(l.whatsapp) : ''}</span>
                </div>
                <div class="ops-item-actions">
                    <a href="${waHref}" target="_blank" rel="noopener" class="ops-mini-btn ops-mini-btn--wa" onclick="moverLead('${escHtml(l.id)}','atendimento')">
                        <i class="fab fa-whatsapp"></i> Responder
                    </a>
                </div>
            </div>
        `;
    }).join('');
}

function updateDashboardSummaryMetrics() {
    updateDashGreeting();
    const total = imoveisData.length;
    const disponiveis = imoveisData.filter(i => (i.status || 'disponivel') === 'disponivel').length;
    const destaques = imoveisData.filter(i => i.destaque === true && i.status !== 'oculto').length;
    const vendidos = imoveisData.filter(i => i.status === 'vendido').length;
    const bairros = [...new Set(imoveisData.map(i => i.bairro).filter(Boolean))];
    const comQuartos = imoveisData.filter(i => parseInt(i.quartos, 10) > 0);
    const mediaQ = comQuartos.length > 0 ? Math.round(comQuartos.reduce((s, i) => s + parseInt(i.quartos, 10), 0) / comQuartos.length) : 0;
    const comPreco = imoveisData.map(i => (window.LBHelpers ? window.LBHelpers.formatPropertyPrice(i).numericPrice : (parseFloat(i.preco) || 0))).filter(n => n > 0);
    const precoMedio = comPreco.length > 0 ? Math.round(comPreco.reduce((s, n) => s + n, 0) / comPreco.length) : 0;

    setEl('total-imoveis', total);
    setEl('total-disponiveis', disponiveis);
    setEl('total-destaques', destaques);
    setEl('total-vendidos', vendidos);
    setEl('total-bairros', bairros.length);
    setEl('media-quartos', mediaQ);
    setEl('preco-medio', precoMedio > 0 ? 'R$ ' + precoMedio.toLocaleString('pt-BR') : '—');
    setEl('badge-imoveis', total);
    renderCatalogQualityRadar();
}

function setupNavigation() {
    document.querySelectorAll('.nav-item').forEach(item => {
        item.addEventListener('click', e => {
            e.preventDefault();
            const sec = item.getAttribute('data-section');
            if (sec === 'adicionar') novoImovel();
            else showSection(sec);
        });
    });
}

// ========== DASHBOARD ==========
const STATIC_IMOVEIS_SEED = [
    { bairro: 'Ipanema', quartos: 2, preco: 850000, area: 80, titulo: 'Apartamento Moderno em Ipanema', descricao: 'Lindo apartamento com 2 quartos a poucos passos da praia. Totalmente reformado com acabamentos de alto padrão.', imagem: 'https://remax.azureedge.net/userimages/60/LargeWM/L_b74eaab9-55e3-43c2-8814-06f6152a1f05.jpg', fotos: ['https://remax.azureedge.net/userimages/60/LargeWM/L_b74eaab9-55e3-43c2-8814-06f6152a1f05.jpg', 'https://files.catbox.moe/ihe3p5.png', 'https://files.catbox.moe/ta8pp6.png', 'https://files.catbox.moe/0tg1le.png'] },
    { bairro: 'Barra da Tijuca', quartos: 3, preco: 1200000, area: 140, titulo: 'Cobertura na Barra da Tijuca', descricao: 'Cobertura ampla com 3 quartos, piscina privativa e acabamentos de altíssimo padrão com vista deslumbrante.', imagem: 'https://imovio.com.br/wp-content/uploads/2023/02/3478296843.jpg', fotos: ['https://imovio.com.br/wp-content/uploads/2023/02/3478296843.jpg', 'https://files.catbox.moe/o4xhj9.png', 'https://files.catbox.moe/ta8pp6.png', 'https://files.catbox.moe/ihe3p5.png'] },
    { bairro: 'Recreio dos Bandeirantes', quartos: 2, preco: 520000, area: 70, titulo: 'Apartamento Moderno no Recreio', descricao: 'Apartamento compacto e moderno no Recreio, próximo à praia e comércios locais.', imagem: 'https://files.catbox.moe/ihe3p5.png', fotos: ['https://files.catbox.moe/ihe3p5.png', 'https://files.catbox.moe/0tg1le.png'] },
    { bairro: 'Leblon', quartos: 3, preco: 1500000, area: 110, titulo: 'Apartamento de Luxo no Leblon', descricao: 'Sofisticado apartamento de 3 quartos no bairro mais valorizado do Rio.', imagem: 'https://files.catbox.moe/ta8pp6.png', fotos: ['https://files.catbox.moe/ta8pp6.png', 'https://files.catbox.moe/ihe3p5.png'] },
    { bairro: 'Copacabana', quartos: 1, preco: 420000, area: 45, titulo: 'Studio em Copacabana', descricao: 'Studio moderno e bem localizado em Copacabana, ideal para investimento.', imagem: 'https://files.catbox.moe/0tg1le.png', fotos: ['https://files.catbox.moe/0tg1le.png'] }
];

async function seedStaticImoveis() {
    try {
        const batch = db.batch();
        const ts = firebase.firestore.FieldValue.serverTimestamp();
        STATIC_IMOVEIS_SEED.forEach(im => {
            const ref = db.collection('imoveis').doc();
            batch.set(ref, { ...im, createdAt: ts, updatedAt: ts });
        });
        await batch.commit();

        showToast('✅ Imóveis de exemplo importados para o banco de dados!');
    } catch (e) {
        console.error('Erro ao fazer seed:', e);
    }
}

async function loadDashboard() {
    if (!db) return;
    try {
        const snap = await db.collection('imoveis').get();
        imoveisData = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        // Se não há imóveis, NÃO faz seed automático sem permissão do painel.
        // (O seed existe, mas só roda quando permitido em config/site ou manualmente.)
        try {
            const siteDoc = await db.collection('config').doc('site').get();
            const siteCfg = siteDoc.exists ? (siteDoc.data() || {}) : {};
            const autoSeed = !!siteCfg?.conteudoPublico?.autoSeedExemplos;
            if (autoSeed && imoveisData.length === 0 && !localStorage.getItem('_lb_seeded')) {
                localStorage.setItem('_lb_seeded', '1');
                await seedStaticImoveis();
                const snap2 = await db.collection('imoveis').get();
                imoveisData = snap2.docs.map(d => ({ id: d.id, ...d.data() }));
            }
        } catch (e) { }
        updateDashboardSummaryMetrics();
        updateQuickPillsCounts();
        updateBairrosDatalist();
        syncMobileBadges();
        loadDashboardVisitas();
        renderBairrosChart('bairros-chart');
        renderRecentList('ultimos-imoveis', 5);
        const lSnap = await db.collection('lixeira').get();
        const lCount = lSnap.size;
        const badgeEl = document.getElementById('badge-lixeira');
        if (badgeEl) { badgeEl.textContent = lCount > 0 ? lCount : ''; badgeEl.style.display = lCount > 0 ? '' : 'none'; }
        // Verifica logins suspeitos para o badge de segurança
        try {
            const secSnap = await db.collection('login_historico').where('status', '==', 'suspeito').get();
            const secBadge = document.getElementById('badge-seguranca');
            if (secBadge) { secBadge.style.display = secSnap.size > 0 ? '' : 'none'; secBadge.textContent = secSnap.size > 0 ? secSnap.size : '!'; }
            const banner = document.getElementById('security-alert-banner');
            const bannerMsg = document.getElementById('security-alert-msg');
            if (banner) banner.style.display = secSnap.size > 0 ? 'flex' : 'none';
            if (bannerMsg && secSnap.size > 0) bannerMsg.textContent = `${secSnap.size} login(s) marcado(s) como suspeito. Revise agora.`;
            if (secSnap.size > 0) showNotification('⚠️ Alerta de segurança', secSnap.size + ' login(s) marcado(s) como suspeito', 'red');
        } catch (_) { }

        // Inicia escuta silenciosa dos Leads para o Badge
        if (typeof carregarLeads === 'function') {
            carregarLeads(); // mantem a UI do badge atualizada
        }

    } catch (e) { console.error(e); }
}

async function loadDashboardVisitas() {
    try {
        const hoje = new Date().toISOString().slice(0, 10);
        const [visitasSnap, imoveisViewsSnap, copiadosSnap] = await Promise.all([
            db.collection('visitas').get(),
            db.collection('visitas_imoveis').get(),
            db.collection('links_copiados').get(),
        ]);

        setEl('dash-visitas-total', visitasSnap.size);
        setEl('dash-views-imoveis', imoveisViewsSnap.size);
        setEl('dash-links-copiados', copiadosSnap.size);

        const visitasDocs = visitasSnap.docs.map(d => d.data());
        const visitasHoje = visitasDocs.filter(v => v.date === hoje);
        const uniqueHoje = new Set(visitasHoje.map(v => v.deviceId)).size;
        setEl('dash-visitas-unique', uniqueHoje);

        // Gráfico 7 dias
        const days7 = {};
        for (let i = 6; i >= 0; i--) {
            const dt = new Date();
            dt.setDate(dt.getDate() - i);
            days7[dt.toISOString().slice(0, 10)] = 0;
        }
        let total7d = 0;
        visitasDocs.forEach(v => {
            if (v.date && Object.prototype.hasOwnProperty.call(days7, v.date)) {
                days7[v.date]++;
                total7d++;
            }
        });
        setEl('dash-visitas-7d', total7d);

        const chartWrap = document.getElementById('dash-7d-chart');
        if (chartWrap) {
            const maxV = Math.max(...Object.values(days7), 1);
            chartWrap.innerHTML = Object.entries(days7).map(([dtStr, cnt]) => {
                const dObj = new Date(dtStr + 'T12:00:00');
                const lbl = dObj.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
                const pct = Math.max(cnt > 0 ? 12 : 4, Math.round((cnt / maxV) * 100));
                const isToday = dtStr === hoje;
                return `<div class="d7-col" title="${cnt} visita(s) em ${lbl}">
                    <span class="d7-val">${cnt}</span>
                    <div class="d7-track"><div class="d7-bar${isToday ? ' is-today' : ''}" style="height:${pct}%;"></div></div>
                    <span class="d7-lbl">${isToday ? 'Hoje' : lbl}</span>
                </div>`;
            }).join('');
        }

        // Top 3 imóveis mais vistos
        const counts = {};
        imoveisViewsSnap.docs.forEach(d => {
            const v = d.data();
            if (!v.imovelId) return;
            if (!counts[v.imovelId]) counts[v.imovelId] = { id: v.imovelId, titulo: v.titulo || 'Imóvel', bairro: v.bairro || '', count: 0 };
            counts[v.imovelId].count++;
        });
        const top3 = Object.values(counts).sort((a, b) => b.count - a.count).slice(0, 3);
        const elTop = document.getElementById('dash-imovel-top');
        if (elTop) {
            elTop.innerHTML = top3.length
                ? top3.map((t, idx) => `
                    <div class="ops-item">
                        <div class="ops-item-info">
                            <strong>#${idx + 1} ${escHtml(t.titulo)}</strong>
                            <span>${escHtml(t.bairro || 'Rio de Janeiro')} · ${t.count} ${t.count === 1 ? 'visualização' : 'visualizações'}</span>
                        </div>
                        <button type="button" class="ops-mini-btn" onclick="editImovel('${escHtml(t.id)}')">Editar</button>
                    </div>
                `).join('')
                : '<p class="empty-message">Nenhuma visualização de imóvel registrada ainda.</p>';
        }

        _startPresencaListener();
        updateFirestoreStatusCard();
    } catch (e) { console.error('loadDashboardVisitas', e); }
}

// ── Online agora — listener em tempo real da coleção presenca ──
let _presencaListener = null;
let _presencaCacheDocs = [];
let _presencaTick = null;
function _startPresencaListener() {
    if (_presencaListener) return; // já ativo

    function computeOnline() {
        const cincoMinAtras = Date.now() - 5 * 60 * 1000;
        let online = 0;
        _presencaCacheDocs.forEach(doc => {
            const ts = doc?.lastSeen;
            const ms = ts?.toMillis?.() || 0;
            if (ms >= cincoMinAtras) online++;
        });
        const el = document.getElementById('dash-online-agora');
        if (el) el.textContent = String(online);
    }

    _presencaListener = db.collection('presenca').onSnapshot(snap => {
        _presencaCacheDocs = snap.docs.map(d => d.data());
        computeOnline();
        if (_presencaTick) clearInterval(_presencaTick);
        _presencaTick = setInterval(computeOnline, 15000);
    }, err => {
        console.warn('presencaListener:', err);
        const el = document.getElementById('dash-online-agora');
        if (el) el.textContent = '—';
    });
}

// ========== SAÚDE DO SISTEMA ==========
const EXPECTED_RULES_TAG = 'rules_2026-03-31';

function _setHealthLine(id, html) {
    const el = document.getElementById(id);
    if (el) el.innerHTML = html;
}

async function runFirestoreHealthCheck() {
    if (!db) return { ok: false, msg: 'Firestore não inicializado' };
    const started = Date.now();
    const today = new Date().toISOString().slice(0, 10);
    const uid = currentUser?.uid ? String(currentUser.uid).slice(0, 48) : 'anon';
    const deviceId = 'admin_' + uid;

    try {
        // 1) Leitura de config/site (deve funcionar sempre)
        await db.collection('config').doc('site').get();

        // 2) Presença: simula escrita no formato do tracker (create/update permitido)
        await db.collection('presenca').doc(deviceId).set({
            deviceId,
            page: 'Admin',
            lastSeen: firebase.firestore.FieldValue.serverTimestamp(),
            date: today,
        }, { merge: true });

        // 3) Leitura mínima de presenca (auth read)
        await db.collection('presenca').limit(1).get();

        const ms = Date.now() - started;
        return { ok: true, msg: `OK • ${ms}ms`, rulesTag: EXPECTED_RULES_TAG, presencaOk: true };
    } catch (e) {
        return { ok: false, msg: (e && e.message) ? e.message : 'Erro', rulesTag: EXPECTED_RULES_TAG, presencaOk: false };
    }
}

async function updateFirestoreStatusCard() {
    const v = document.getElementById('dash-firestore-ok');
    const meta = document.getElementById('dash-firestore-meta');
    if (!v || !meta) return;
    v.textContent = '...';
    meta.textContent = 'Status Firestore';
    const r = await runFirestoreHealthCheck();
    if (r.ok) {
        v.textContent = 'OK';
        v.style.color = 'var(--green)';
        meta.textContent = `rules: ${r.rulesTag} • presença: ok`;
    } else {
        v.textContent = 'Erro';
        v.style.color = 'var(--red)';
        meta.textContent = `rules: ${r.rulesTag} • presença: falhou`;
    }
}

function _fmtTs(ts) {
    try {
        const ms = ts?.toMillis?.();
        if (!ms) return '—';
        return new Date(ms).toLocaleString('pt-BR');
    } catch { return '—'; }
}

async function loadSaudeSistema() {
    const c1 = document.getElementById('saude-firestore-content');
    const c2 = document.getElementById('saude-erros-content');
    if (c1) c1.innerHTML = '<span class="loading"></span> Verificando...';
    if (c2) c2.innerHTML = '<span class="loading"></span> Carregando logs...';

    // Firestore status
    const r = await runFirestoreHealthCheck();
    if (c1) {
        c1.innerHTML = `
            <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:1rem;">
                <div style="padding:1rem;border:1px solid var(--border);border-radius:var(--radius);background:var(--bg-elevated);">
                    <div style="font-size:.7rem;color:var(--text-muted);text-transform:uppercase;letter-spacing:.06em;">Conexão</div>
                    <div style="margin-top:.35rem;font-family:var(--font-display);font-weight:800;font-size:1.25rem;color:${r.ok ? 'var(--green)' : 'var(--red)'};">${r.ok ? 'OK' : 'ERRO'}</div>
                    <div style="margin-top:.25rem;color:var(--text-secondary);font-size:.82rem;">${r.msg}</div>
                </div>
                <div style="padding:1rem;border:1px solid var(--border);border-radius:var(--radius);background:var(--bg-elevated);">
                    <div style="font-size:.7rem;color:var(--text-muted);text-transform:uppercase;letter-spacing:.06em;">Rules tag</div>
                    <div style="margin-top:.35rem;font-family:monospace;font-weight:700;color:var(--text-primary);">${r.rulesTag || EXPECTED_RULES_TAG}</div>
                    <div style="margin-top:.25rem;color:var(--text-muted);font-size:.78rem;">Se a tag não bater com o deploy, pode haver bloqueios.</div>
                </div>
                <div style="padding:1rem;border:1px solid var(--border);border-radius:var(--radius);background:var(--bg-elevated);">
                    <div style="font-size:.7rem;color:var(--text-muted);text-transform:uppercase;letter-spacing:.06em;">Presença</div>
                    <div style="margin-top:.35rem;font-family:var(--font-display);font-weight:800;font-size:1.25rem;color:${r.presencaOk ? 'var(--green)' : 'var(--red)'};">${r.presencaOk ? 'OK' : 'FALHOU'}</div>
                    <div style="margin-top:.25rem;color:var(--text-secondary);font-size:.82rem;">Online agora depende de /presenca</div>
                </div>
            </div>
            <div style="margin-top:1rem;display:flex;justify-content:flex-end;">
                <button class="btn-secondary" onclick="loadSaudeSistema()"><i class="fas fa-sync"></i> Rechecar</button>
            </div>
        `;
    }

    // Logs: últimos erros do público
    try {
        const snap = await db.collection('eventos')
            .where('eventName', '==', 'client_error')
            .orderBy('timestamp', 'desc')
            .limit(40)
            .get();
        const rows = snap.docs.map(d => d.data());
        if (!c2) return;
        if (!rows.length) {
            c2.innerHTML = `<div class="empty-message">Nenhum erro capturado ainda.</div>`;
            return;
        }
        c2.innerHTML = `
            <div style="display:flex;flex-direction:column;gap:.7rem;">
                ${rows.map(e => {
            const ed = e.eventData || {};
            const msg = (ed.message || '').toString();
            const kind = (ed.kind || 'error').toString();
            const src = (ed.source || '').toString();
            const path = (ed.path || '').toString();
            const when = _fmtTs(e.timestamp);
            return `
                        <div style="border:1px solid var(--border);border-radius:var(--radius);background:var(--bg-elevated);padding:.9rem 1rem;">
                            <div style="display:flex;gap:.6rem;align-items:center;justify-content:space-between;flex-wrap:wrap;">
                                <div style="display:flex;gap:.5rem;align-items:center;min-width:0;">
                                    <span style="font-size:.68rem;font-weight:800;text-transform:uppercase;letter-spacing:.06em;padding:.15rem .55rem;border-radius:999px;border:1px solid var(--border);background:rgba(255,255,255,0.02);color:var(--text-secondary);">${kind}</span>
                                    <span style="color:var(--text-primary);font-weight:700;font-size:.86rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:520px;">${msg || 'Erro'}</span>
                                </div>
                                <span style="color:var(--text-muted);font-size:.75rem;">${when}</span>
                            </div>
                            <div style="margin-top:.35rem;color:var(--text-muted);font-size:.78rem;display:flex;gap:.6rem;flex-wrap:wrap;">
                                ${path ? `<span><i class="fas fa-link" style="opacity:.6;"></i> ${path}</span>` : ''}
                                ${src ? `<span><i class="fas fa-file-alt" style="opacity:.6;"></i> ${src}</span>` : ''}
                            </div>
                            ${ed.stack ? `<details style="margin-top:.55rem;"><summary style="cursor:pointer;color:var(--text-secondary);font-size:.78rem;">Stack</summary><pre style="white-space:pre-wrap;color:var(--text-muted);font-size:.75rem;margin-top:.5rem;">${String(ed.stack).replace(/</g, '&lt;')}</pre></details>` : ''}
                        </div>
                    `;
        }).join('')}
            </div>
        `;
    } catch (e) {
        if (c2) c2.innerHTML = `<div class="empty-message">Erro ao carregar logs.</div>`;
    }
}

function renderBairrosChart(containerId) {
    const el = document.getElementById(containerId); if (!el) return;
    const counts = {}; imoveisData.forEach(i => counts[i.bairro] = (counts[i.bairro] || 0) + 1);
    const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]); const max = sorted[0]?.[1] || 1;
    el.innerHTML = sorted.map(([b, n]) => `<div class="chart-bar"><span class="chart-label">${b}</span><div class="chart-track"><div class="chart-fill" style="width:${(n / max) * 100}%"></div></div><span class="chart-value">${n}</span></div>`).join('') || '<p class="empty-message">Nenhum imóvel cadastrado</p>';
}

function _adminFallbackThumb(label) {
    if (window.LBHelpers && window.LBHelpers.getImageFallbackDataUri) {
        return window.LBHelpers.getImageFallbackDataUri({ kind: 'property', label: label || 'Foto' });
    }
    return '';
}

function renderRecentList(containerId, limit) {
    const el = document.getElementById(containerId); if (!el) return;
    const recent = [...imoveisData].sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)).slice(0, limit);
    if (!recent.length) { el.innerHTML = '<p class="empty-message">Nenhum imóvel cadastrado</p>'; return; }
    const fb = _adminFallbackThumb('Imóvel');
    el.innerHTML = recent.map(i => {
        const precoTxt = window.LBHelpers ? window.LBHelpers.formatPropertyPrice(i).display : ('R$ ' + Number(i.preco || 0).toLocaleString('pt-BR'));
        return `<div class="recent-item" style="cursor:pointer;" onclick="editImovel('${escHtml(i.id)}')" title="Clique para editar">
            <img src="${escHtml(i.imagem || fb)}" referrerpolicy="no-referrer" onerror="if(window.LBHelpers) window.LBHelpers.applyImageFallback(this,'property','Foto')">
            <div class="recent-info"><strong>${escHtml(i.titulo || 'Sem título')}</strong><span>${escHtml(i.bairro || '—')}${i.quartos ? ' · ' + i.quartos + ' qts' : ''}</span></div>
            <span class="recent-price">${escHtml(precoTxt)}</span>
        </div>`;
    }).join('');
}

// ========== LISTA DE IMÓVEIS + FILTROS RÁPIDOS + AÇÕES 1 CLIQUE ==========
let _imoveisQuickFilter = '';

function updateQuickPillsCounts() {
    const all = imoveisData.length;
    const disp = imoveisData.filter(i => (i.status || 'disponivel') === 'disponivel').length;
    const dest = imoveisData.filter(i => i.destaque === true).length;
    const vend = imoveisData.filter(i => i.status === 'vendido').length;
    const ocul = imoveisData.filter(i => i.status === 'oculto').length;
    setEl('qpill-all', all);
    setEl('qpill-disp', disp);
    setEl('qpill-dest', dest);
    setEl('qpill-vend', vend);
    setEl('qpill-ocul', ocul);
}

function setImoveisQuickFilter(filterKey) {
    _imoveisQuickFilter = filterKey || '';
    document.querySelectorAll('#imoveis-quick-pills .qpill').forEach(btn => {
        btn.classList.toggle('active', (btn.dataset.qfilter || '') === _imoveisQuickFilter);
    });
    const statusSel = document.getElementById('filter-status');
    if (statusSel) {
        if (['disponivel', 'vendido', 'oculto', 'reservado', 'alugado'].includes(_imoveisQuickFilter)) {
            statusSel.value = _imoveisQuickFilter;
        } else {
            statusSel.value = '';
        }
    }
    applyImoveisFilter();
}

async function loadImoveisTable() {
    if (!db) return;
    try {
        if (typeof _realtimeActive !== 'undefined' && _realtimeActive && imoveisData.length > 0) {
            updateQuickPillsCounts(); applyImoveisFilter(); updateBairroFilter(imoveisData); return;
        }
        const snap = await db.collection('imoveis').orderBy('createdAt', 'desc').get();
        imoveisData = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        updateQuickPillsCounts(); applyImoveisFilter(); updateBairroFilter(imoveisData);
    } catch (e) { showToast('Erro ao carregar imóveis', 'error'); }
}

let _imoveisViewMode = 'grid';
try { _imoveisViewMode = localStorage.getItem('_lb_adm_view_mode') || 'grid'; } catch { }
const _selectedImoveis = new Set();

function setImoveisViewMode(mode) {
    _imoveisViewMode = mode === 'table' ? 'table' : 'grid';
    try { localStorage.setItem('_lb_adm_view_mode', _imoveisViewMode); } catch { }
    document.getElementById('vmt-grid')?.classList.toggle('active', _imoveisViewMode === 'grid');
    document.getElementById('vmt-table')?.classList.toggle('active', _imoveisViewMode === 'table');
    const gv = document.getElementById('imoveis-grid-view');
    const tw = document.getElementById('imoveis-table-wrap');
    if (gv) gv.style.display = _imoveisViewMode === 'grid' ? 'grid' : 'none';
    if (tw) tw.style.display = _imoveisViewMode === 'table' ? 'block' : 'none';
    applyImoveisFilter();
}

function updateBulkBar() {
    const bar = document.getElementById('bulk-actions-bar');
    const cnt = document.getElementById('bulk-selected-count');
    if (cnt) cnt.textContent = _selectedImoveis.size;
    if (bar) bar.style.display = _selectedImoveis.size > 0 ? 'flex' : 'none';
}

function toggleSelectImovel(id, checked) {
    if (checked) _selectedImoveis.add(String(id));
    else _selectedImoveis.delete(String(id));
    updateBulkBar();
}

function toggleSelectAllImoveis(checked) {
    document.querySelectorAll('.bulk-item-check').forEach(cb => {
        cb.checked = checked;
        if (checked) _selectedImoveis.add(String(cb.dataset.id));
        else _selectedImoveis.delete(String(cb.dataset.id));
    });
    updateBulkBar();
}

function clearBulkSelection() {
    _selectedImoveis.clear();
    document.querySelectorAll('.bulk-item-check').forEach(cb => { cb.checked = false; });
    const allCb = document.getElementById('bulk-select-all');
    if (allCb) allCb.checked = false;
    updateBulkBar();
}

async function runBulkAction(action) {
    if (!_selectedImoveis.size || !db) return;
    const ids = Array.from(_selectedImoveis);
    if (action === 'lixeira' && !confirm(`Mover ${ids.length} imóvel(is) selecionado(s) para a lixeira?`)) return;

    try {
        if (action === 'lixeira') {
            for (const id of ids) {
                const doc = await db.collection('imoveis').doc(id).get();
                if (!doc.exists) continue;
                const d = doc.data();
                d.deletedAt = firebase.firestore.FieldValue.serverTimestamp();
                d.originalId = id;
                await db.collection('lixeira').doc(id).set(d);
                await db.collection('imoveis').doc(id).delete();
            }
            showToast(`${ids.length} imóvel(is) movido(s) para a lixeira.`);
        } else {
            const batch = db.batch();
            const ts = firebase.firestore.FieldValue.serverTimestamp();
            ids.forEach(id => {
                const ref = db.collection('imoveis').doc(id);
                if (action === 'destaque') batch.update(ref, { destaque: true, updatedAt: ts });
                else if (action === 'disponivel') batch.update(ref, { status: 'disponivel', updatedAt: ts });
                else if (action === 'oculto') batch.update(ref, { status: 'oculto', updatedAt: ts });
            });
            await batch.commit();
            showToast(`Ação aplicada em ${ids.length} imóvel(is)!`);
        }
        clearBulkSelection();
    } catch (e) {
        showToast('Erro na ação em lote', 'error');
    }
}

function _qualityColor(score) {
    if (score >= 80) return '#22c55e';
    if (score >= 55) return '#f59e0b';
    return '#ef4444';
}

function renderImoveisGrid(list) {
    const grid = document.getElementById('imoveis-grid-view');
    if (!grid) return;
    if (!list.length) {
        grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;color:var(--text-muted);padding:3rem;background:var(--bg-card);border:1px solid var(--border);border-radius:14px;">Nenhum imóvel encontrado com estes filtros.</div>';
        return;
    }
    const fb = _adminFallbackThumb('Foto');
    const statusMap = { disponivel: 'Disponível', vendido: 'Vendido', reservado: 'Reservado', alugado: 'Alugado', oculto: 'Oculto' };

    grid.innerHTML = list.map(i => {
        const isDestaque = i.destaque === true;
        const st = i.status || 'disponivel';
        const isVendido = st === 'vendido';
        const isOculto = st === 'oculto';
        const precoTxt = window.LBHelpers ? window.LBHelpers.formatPropertyPrice(i).display : ('R$ ' + Number(i.preco || 0).toLocaleString('pt-BR'));
        const q = computePropertyQuality(i);
        const qCol = _qualityColor(q.score);
        const checked = _selectedImoveis.has(String(i.id)) ? 'checked' : '';
        const specs = [i.bairro, i.area ? `${i.area} m²` : null, i.quartos ? `${i.quartos} qts` : null, i.vagas ? `${i.vagas} vg` : null].filter(Boolean);

        return `
        <article class="admin-prop-card${isDestaque ? ' is-destaque' : ''}${isOculto ? ' is-oculto' : ''}">
            <div class="apc-media">
                <input type="checkbox" class="apc-check bulk-item-check" data-id="${escHtml(i.id)}" ${checked} onchange="toggleSelectImovel('${escHtml(i.id)}',this.checked)" aria-label="Selecionar imóvel">
                <img src="${escHtml(i.imagem || fb)}" alt="${escHtml(i.titulo || 'Imóvel')}" referrerpolicy="no-referrer" onerror="if(window.LBHelpers) window.LBHelpers.applyImageFallback(this,'property','Foto')">
                <div class="apc-badges-top">
                    <span class="status-badge status-${escHtml(st)}">${statusMap[st] || 'Disponível'}</span>
                    ${isDestaque ? '<span class="status-badge" style="background:rgba(245,158,11,.22);color:#fbbf24;">★ Destaque</span>' : ''}
                </div>
            </div>
            <div class="apc-body">
                <div class="apc-title" onclick="editImovel('${escHtml(i.id)}')">${escHtml(i.titulo || 'Sem título')}</div>
                <div class="apc-meta">${specs.map(s => `<span>${escHtml(s)}</span>`).join('<span>·</span>')}</div>
                <div class="apc-price-row">
                    <span class="ac-price">${escHtml(precoTxt)}</span>
                    <div class="quality-meter" title="${q.missing.length ? 'Falta: ' + q.missing.join(', ') : 'Anúncio completo!'}">
                        <div class="quality-bar"><div class="quality-bar-fill" style="width:${q.score}%;background:${qCol};"></div></div>
                        <span style="color:${qCol};font-weight:700;">${q.score}%</span>
                    </div>
                </div>
                <div class="apc-actions">
                    <div class="table-actions">
                        <button type="button" onclick="editImovel('${escHtml(i.id)}')" class="btn-edit" title="Editar completo"><i class="fas fa-pen"></i></button>
                        <button type="button" onclick="openQuickEdit('${escHtml(i.id)}')" class="btn-edit" title="Edição rápida (preço/status)" style="color:#c084fc;"><i class="fas fa-bolt"></i></button>
                        <button type="button" onclick="openMarketingKit('${escHtml(i.id)}')" class="btn-edit" title="Kit de Divulgação (WhatsApp & Instagram)" style="color:#25d366;"><i class="fas fa-bullhorn"></i></button>
                        <button type="button" onclick="duplicateImovel('${escHtml(i.id)}')" class="btn-edit" title="Duplicar imóvel" style="color:#38bdf8;"><i class="fas fa-clone"></i></button>
                        <button type="button" onclick="toggleDestaque('${escHtml(i.id)}',${isDestaque})" class="btn-edit" title="${isDestaque ? 'Remover destaque' : 'Destacar na Home'}" style="${isDestaque ? 'color:var(--amber);border-color:var(--amber);' : ''}"><i class="fas fa-star"></i></button>
                        <button type="button" onclick="toggleQuickStatus('${escHtml(i.id)}','vendido')" class="btn-edit" title="${isVendido ? 'Marcar Disponível' : 'Marcar Vendido'}" style="${isVendido ? 'color:var(--red);border-color:rgba(239,68,68,.45);' : ''}"><i class="fas fa-handshake"></i></button>
                        <a href="imoveis.html?imovel=${encodeURIComponent(i.id)}" target="_blank" rel="noopener" class="btn-edit" title="Abrir no site público" style="color:var(--accent);text-decoration:none;display:inline-flex;align-items:center;justify-content:center;"><i class="fas fa-external-link-alt"></i></a>
                        <button type="button" onclick="moveToLixeira('${escHtml(i.id)}')" class="btn-trash" title="Mover para lixeira"><i class="fas fa-trash"></i></button>
                    </div>
                </div>
            </div>
        </article>`;
    }).join('');
}

function renderImoveisTable(list) {
    renderImoveisGrid(list);
    const gv = document.getElementById('imoveis-grid-view');
    const tw = document.getElementById('imoveis-table-wrap');
    if (gv) gv.style.display = _imoveisViewMode === 'grid' ? 'grid' : 'none';
    if (tw) tw.style.display = _imoveisViewMode === 'table' ? 'block' : 'none';
    document.getElementById('vmt-grid')?.classList.toggle('active', _imoveisViewMode === 'grid');
    document.getElementById('vmt-table')?.classList.toggle('active', _imoveisViewMode === 'table');

    const tbody = document.getElementById('imoveis-table-body'); if (!tbody) return;
    if (!list.length) {
        tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;color:var(--text-muted);padding:2.2rem;">Nenhum imóvel encontrado com estes filtros</td></tr>';
        return;
    }
    const fb = _adminFallbackThumb('Foto');
    tbody.innerHTML = list.map(i => {
        const isDestaque = i.destaque === true;
        const st = i.status || 'disponivel';
        const statusMap = { disponivel: 'Disponível', vendido: 'Vendido', reservado: 'Reservado', alugado: 'Alugado', oculto: 'Oculto' };
        const statusLabel = statusMap[st] || 'Disponível';
        const precoTxt = window.LBHelpers ? window.LBHelpers.formatPropertyPrice(i).display : ('R$ ' + Number(i.preco || 0).toLocaleString('pt-BR'));
        const selos = window.LBHelpers ? window.LBHelpers.getPropertyBadges(i) : [];
        const isVendido = st === 'vendido';
        const isOculto = st === 'oculto';
        const q = computePropertyQuality(i);
        const qCol = _qualityColor(q.score);
        const checked = _selectedImoveis.has(String(i.id)) ? 'checked' : '';
        return `<tr style="${isDestaque ? 'background:rgba(245,158,11,0.04);border-left:2px solid var(--amber);' : (isOculto ? 'opacity:0.65;' : '')}">
            <td><input type="checkbox" class="bulk-item-check" data-id="${escHtml(i.id)}" ${checked} onchange="toggleSelectImovel('${escHtml(i.id)}',this.checked)" aria-label="Selecionar"></td>
            <td data-label="Foto"><img src="${escHtml(i.imagem || fb)}" class="table-img" referrerpolicy="no-referrer" onerror="if(window.LBHelpers) window.LBHelpers.applyImageFallback(this,'property','Foto')"></td>
            <td data-label="Imóvel" style="color:var(--text-primary);font-weight:500;">
                <div style="display:flex;align-items:center;gap:.35rem;flex-wrap:wrap;">
                    <span style="cursor:pointer;" onclick="editImovel('${escHtml(i.id)}')">${escHtml(i.titulo || 'Sem título')}</span>
                    ${isDestaque ? '<span style="background:var(--amber-soft);color:var(--amber);font-size:.65rem;padding:.1rem .45rem;border-radius:99px;font-weight:700;">★ DESTAQUE</span>' : ''}
                    ${selos.slice(0, 2).map(s => `<span style="background:rgba(168,85,247,.16);color:#d8b4fe;font-size:.64rem;padding:.08rem .42rem;border-radius:99px;font-weight:600;">${escHtml(s)}</span>`).join('')}
                </div>
                ${i.legenda ? `<div style="font-size:.73rem;color:var(--text-muted);margin-top:.15rem;max-width:300px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escHtml(i.legenda)}</div>` : ''}
            </td>
            <td data-label="Bairro">${escHtml(i.bairro || '—')}</td>
            <td data-label="Qualidade">
                <div class="quality-meter" title="${q.missing.length ? 'Falta: ' + q.missing.join(', ') : 'Completo!'}">
                    <div class="quality-bar"><div class="quality-bar-fill" style="width:${q.score}%;background:${qCol};"></div></div>
                    <span style="color:${qCol};font-weight:700;">${q.score}%</span>
                </div>
            </td>
            <td data-label="Status"><span class="status-badge status-${escHtml(st)}">${statusLabel}</span></td>
            <td data-label="Preço" style="color:var(--accent);font-weight:600;white-space:nowrap;">${escHtml(precoTxt)}</td>
            <td data-label="Ações rápidas">
                <div class="table-actions">
                    <button type="button" onclick="editImovel('${escHtml(i.id)}')" class="btn-edit" title="Editar"><i class="fas fa-pen"></i></button>
                    <button type="button" onclick="openQuickEdit('${escHtml(i.id)}')" class="btn-edit" title="Edição rápida (preço/status)" style="color:#c084fc;"><i class="fas fa-bolt"></i></button>
                    <button type="button" onclick="openMarketingKit('${escHtml(i.id)}')" class="btn-edit" title="Kit de Divulgação (WhatsApp & Instagram)" style="color:#25D366;"><i class="fas fa-bullhorn"></i></button>
                    <button type="button" onclick="duplicateImovel('${escHtml(i.id)}')" class="btn-edit" title="Duplicar imóvel" style="color:#38bdf8;"><i class="fas fa-clone"></i></button>
                    <button type="button" onclick="toggleDestaque('${escHtml(i.id)}',${isDestaque})" class="btn-edit" title="${isDestaque ? 'Remover destaque na Home' : 'Destacar na Home'}" style="${isDestaque ? 'color:var(--amber);border-color:var(--amber);' : ''}"><i class="fas fa-star"></i></button>
                    <button type="button" onclick="toggleQuickStatus('${escHtml(i.id)}','vendido')" class="btn-edit" title="${isVendido ? 'Marcar como Disponível' : 'Marcar como Vendido'}" style="${isVendido ? 'color:var(--red);border-color:rgba(239,68,68,.45);' : ''}"><i class="fas fa-handshake"></i></button>
                    <button type="button" onclick="toggleQuickStatus('${escHtml(i.id)}','oculto')" class="btn-edit" title="${isOculto ? 'Reexibir no site' : 'Ocultar do site'}" style="${isOculto ? 'color:var(--purple);border-color:rgba(168,85,247,.45);' : ''}"><i class="fas ${isOculto ? 'fa-eye' : 'fa-eye-slash'}"></i></button>
                    <a href="imoveis.html?imovel=${encodeURIComponent(i.id)}" target="_blank" rel="noopener" class="btn-edit" title="Abrir no site público" style="color:var(--green);text-decoration:none;display:inline-flex;align-items:center;justify-content:center;"><i class="fas fa-external-link-alt"></i></a>
                    <button type="button" onclick="moveToLixeira('${escHtml(i.id)}')" class="btn-trash" title="Mover para lixeira"><i class="fas fa-trash"></i></button>
                </div>
            </td>
        </tr>`;
    }).join('');
}

// ── Quick Edit (Edição rápida de Preço, Status e Destaque) ──
function openQuickEdit(id) {
    const imo = imoveisData.find(i => i.id === id);
    if (!imo) return;
    const modal = document.getElementById('quick-edit-modal');
    if (!modal) return;
    document.getElementById('qe-id').value = id;
    setEl('qe-title', 'Edição Rápida');
    setEl('qe-sub', imo.titulo || 'Imóvel');
    document.getElementById('qe-status').value = imo.status || 'disponivel';
    const mode = imo.precoModo || (imo.precoTexto && !imo.preco ? 'livre' : 'normal');
    document.getElementById('qe-preco-modo').value = mode;
    document.getElementById('qe-preco').value = imo.preco ? Number(imo.preco).toLocaleString('pt-BR') : '';
    document.getElementById('qe-preco-texto').value = imo.precoTexto || '';
    document.getElementById('qe-destaque').checked = imo.destaque === true;
    syncQuickEditPriceMode();
    modal.classList.add('active');
}

function closeQuickEdit() {
    document.getElementById('quick-edit-modal')?.classList.remove('active');
}

function syncQuickEditPriceMode() {
    const mode = document.getElementById('qe-preco-modo')?.value || 'normal';
    const numWrap = document.getElementById('qe-preco-num-wrap');
    const txtWrap = document.getElementById('qe-preco-txt-wrap');
    if (numWrap) numWrap.style.display = mode === 'normal' ? '' : 'none';
    if (txtWrap) txtWrap.style.display = mode === 'livre' ? '' : 'none';
}

// ── Kit de Divulgação (Copy WhatsApp + Legenda Instagram + Link) ──
function openMarketingKit(id) {
    const imo = imoveisData.find(i => i.id === id);
    if (!imo) return;
    const modal = document.getElementById('marketing-kit-modal');
    if (!modal) return;

    const url = `${window.location.origin}/imoveis.html?imovel=${encodeURIComponent(id)}`;
    const preco = window.LBHelpers ? window.LBHelpers.formatPropertyPrice(imo).display : ('R$ ' + Number(imo.preco || 0).toLocaleString('pt-BR'));
    const specs = [
        imo.area ? `${imo.area}m²` : null,
        imo.quartos ? `${imo.quartos} quartos` : null,
        imo.suites ? `${imo.suites} suítes` : null,
        imo.vagas ? `${imo.vagas} vagas` : null,
    ].filter(Boolean).join(' · ');
    const feats = Array.isArray(imo.diferenciais) && imo.diferenciais.length ? `\n✨ ${imo.diferenciais.slice(0, 5).join(' · ')}` : '';
    const bairroTag = String(imo.bairro || 'RioDeJaneiro').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]/g, '');

    const waCopy = [
        `🏡 *${imo.titulo || 'Oportunidade Exclusiva'}*`,
        `📍 ${imo.bairro || 'Rio de Janeiro'}${imo.localidade ? ' — ' + imo.localidade : ''}`,
        specs ? `📐 ${specs}` : null,
        `💰 *${preco}*`,
        imo.legenda ? `\n${imo.legenda}` : null,
        feats || null,
        `\n👉 Veja todas as fotos e detalhes:\n${url}`,
    ].filter(Boolean).join('\n');

    const igCopy = [
        `${imo.titulo || 'Imóvel de Alto Padrão'} — ${imo.bairro || 'Rio de Janeiro'}`,
        '',
        imo.legenda || (imo.descricao || '').slice(0, 180) || 'Uma oportunidade selecionada com curadoria para quem busca localização, conforto e valorização.',
        '',
        specs ? `Detalhes: ${specs}` : null,
        `Valor: ${preco}`,
        '',
        'Quer receber fotos completas, planta ou agendar sua visita? Me chame no link da bio ou pelo WhatsApp (21) 98142-4469.',
        'Leandro Bomfim · CRECI-RJ 97315',
        '',
        `#imoveisrj #${bairroTag.toLowerCase()} #imoveisdealtopadrao #riodejaneiro #corretordeimoveis #leandrobomfim`,
    ].filter(x => x !== null).join('\n');

    setEl('mk-sub', imo.titulo || 'Imóvel');
    document.getElementById('mk-wa-text').value = waCopy;
    document.getElementById('mk-ig-text').value = igCopy;
    document.getElementById('mk-link-text').value = url;
    const waOpen = document.getElementById('mk-wa-open');
    if (waOpen) waOpen.href = `https://api.whatsapp.com/send?text=${encodeURIComponent(waCopy)}`;
    modal.classList.add('active');
}

function closeMarketingKit() {
    document.getElementById('marketing-kit-modal')?.classList.remove('active');
}

function copyMkText(elId) {
    const el = document.getElementById(elId);
    if (!el) return;
    const txt = el.value || '';
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(() => showToast('Copiado para a área de transferência!'))
            .catch(() => { el.select(); document.execCommand('copy'); showToast('Copiado!'); });
    } else {
        el.select();
        document.execCommand('copy');
        showToast('Copiado!');
    }
}

function shareImovelWhatsApp(id) {
    const imovel = imoveisData.find(i => i.id === id);
    if (!imovel) return;
    const url = `${window.location.origin}/imoveis.html?imovel=${encodeURIComponent(id)}`;
    const preco = window.LBHelpers ? window.LBHelpers.formatPropertyPrice(imovel).display : ('R$ ' + Number(imovel.preco || 0).toLocaleString('pt-BR'));
    const specs = [imovel.area ? `${imovel.area}m²` : null, imovel.quartos ? `${imovel.quartos} quartos` : null].filter(Boolean).join(' | ');
    const msg = `🏢 *${imovel.titulo}*\n📍 ${imovel.bairro || 'Rio de Janeiro'}\n💰 ${preco}${specs ? '\n📐 ' + specs : ''}\n\n👉 Veja fotos e todos os detalhes:\n${url}`;
    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
}

function copyImovelLink(id) {
    const url = `${window.location.origin}/imoveis.html?imovel=${encodeURIComponent(id)}`;
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(() => showToast('Link direto do imóvel copiado!', 'success'))
            .catch(() => prompt('Copie o link:', url));
    } else {
        prompt('Copie o link:', url);
    }
}

async function toggleQuickStatus(id, targetStatus) {
    const imo = imoveisData.find(i => i.id === id);
    if (!imo || !db) return;
    const currentStatus = imo.status || 'disponivel';
    const nextStatus = currentStatus === targetStatus ? 'disponivel' : targetStatus;
    try {
        await db.collection('imoveis').doc(id).update({
            status: nextStatus,
            updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        });
        const labels = { disponivel: 'Disponível', vendido: 'Vendido', oculto: 'Oculto' };
        showToast(`Status alterado para ${labels[nextStatus] || nextStatus}!`);
    } catch (e) {
        showToast('Erro ao alterar status', 'error');
    }
}

async function duplicateImovel(id) {
    const imo = imoveisData.find(i => i.id === id);
    if (!imo) { showToast('Imóvel não encontrado', 'error'); return; }
    await editImovel(id, { duplicate: true });
    showToast('Imóvel duplicado no editor — ajuste o que precisar e salve!', 'success');
}

function exportarImoveisCSV() {
    if (!imoveisData || !imoveisData.length) {
        showToast('Nenhum imóvel disponível para exportar.', 'error');
        return;
    }
    const headers = ['ID', 'Titulo', 'Bairro', 'Tipo', 'Quartos', 'Suites', 'Vagas', 'Area', 'Preco', 'Condominio', 'IPTU', 'Status', 'Destaque'];
    const rows = imoveisData.map(i => [
        `"${i.id || ''}"`,
        `"${(i.titulo || '').replace(/"/g, '""')}"`,
        `"${(i.bairro || '').replace(/"/g, '""')}"`,
        `"${(i.tipo || '').replace(/"/g, '""')}"`,
        i.quartos || 0,
        i.suites || 0,
        i.vagas || 0,
        i.area || 0,
        i.preco || 0,
        i.condominio || 0,
        i.iptu || 0,
        `"${i.status || 'disponivel'}"`,
        i.destaque ? 'Sim' : 'Nao'
    ]);
    const csvContent = '\uFEFF' + [headers.join(';'), ...rows.map(r => r.join(';'))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `imoveis_leandro_bomfim_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('Planilha CSV gerada com sucesso!', 'success');
}

async function toggleDestaque(id, isDestaque) {
    try {
        await db.collection('imoveis').doc(id).update({
            destaque: !isDestaque,
            updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        });
        showToast(!isDestaque ? 'Imóvel destacado na Home!' : 'Destaque removido.');
    } catch (e) { showToast('Erro ao alterar destaque', 'error'); }
}

function updateBairroFilter(list) {
    const sel = document.getElementById('filter-bairro'); if (!sel) return;
    const prev = sel.value;
    const bairros = [...new Set(list.map(i => i.bairro).filter(Boolean))].sort();
    sel.innerHTML = '<option value="">Todos os bairros</option>' + bairros.map(b => `<option value="${escHtml(b)}">${escHtml(b)}</option>`).join('');
    if (prev && bairros.includes(prev)) sel.value = prev;
    updateBairrosDatalist();
}

function updateBairrosDatalist() {
    const dl = document.getElementById('bairros-datalist');
    if (!dl) return;
    const defaults = [
        'Ipanema', 'Leblon', 'Copacabana', 'Botafogo', 'Flamengo', 'Lagoa', 'Jardim Botânico', 'Gávea',
        'Barra da Tijuca', 'Barra Olímpica', 'Recreio dos Bandeirantes', 'Jacarepaguá',
        'Vargem Grande', 'Vargem Pequena', 'Pedra de Guaratiba', 'Grumari', 'Camorim', 'Taquara', 'Curicica',
    ];
    const fromDb = imoveisData.map(i => String(i.bairro || '').trim()).filter(Boolean);
    const all = [...new Set([...defaults, ...fromDb])].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    dl.innerHTML = all.map(b => `<option value="${escHtml(b)}"></option>`).join('');
}

// ========== LIXEIRA ==========
async function moveToLixeira(id) {
    if (!db) return;
    try {
        const doc = await db.collection('imoveis').doc(id).get();
        if (!doc.exists) { showToast('Imóvel não encontrado', 'error'); return; }
        const data = doc.data(); data.deletedAt = firebase.firestore.FieldValue.serverTimestamp(); data.originalId = id;
        await db.collection('lixeira').doc(id).set(data);
        await db.collection('imoveis').doc(id).delete();
        showToast('Imóvel movido para a lixeira.');
    } catch (e) { console.error(e); showToast('Erro ao mover para lixeira', 'error'); }
}

async function loadLixeira() {
    if (!db) return;
    try {
        const snap = await db.collection('lixeira').get();
        lixeiraData = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        renderLixeiraTable(lixeiraData);
    } catch (e) { showToast('Erro ao carregar lixeira', 'error'); }
}

function renderLixeiraTable(list) {
    const container = document.getElementById('lixeira-container'); if (!container) return;
    if (!list.length) {
        container.innerHTML = '<div class="empty-state"><i class="fas fa-trash-alt"></i><h3>Lixeira vazia</h3><p>Os imóveis excluídos aparecem aqui.</p></div>';
        return;
    }
    const fb = _adminFallbackThumb('Foto');
    container.innerHTML = `<div class="table-container"><table class="data-table"><thead><tr><th>Foto</th><th>Título</th><th>Bairro</th><th>Preço</th><th>Ações</th></tr></thead><tbody>${list.map(i => {
        const precoTxt = window.LBHelpers ? window.LBHelpers.formatPropertyPrice(i).display : ('R$ ' + Number(i.preco || 0).toLocaleString('pt-BR'));
        return `<tr><td data-label="Foto"><img src="${escHtml(i.imagem || fb)}" class="table-img" referrerpolicy="no-referrer" onerror="if(window.LBHelpers) window.LBHelpers.applyImageFallback(this,'property','Foto')"></td><td data-label="Título" style="color:var(--text-primary);font-weight:500;">${escHtml(i.titulo || '')}</td><td data-label="Bairro">${escHtml(i.bairro || '—')}</td><td data-label="Preço" style="color:var(--accent);font-weight:600;">${escHtml(precoTxt)}</td><td data-label="Ações"><div class="table-actions"><button onclick="restaurarImovel('${escHtml(i.id)}')" class="btn-edit" title="Restaurar" style="color:var(--green);background:var(--green-soft);gap:.3rem;width:auto;padding:0 .7rem;font-size:.75rem;"><i class="fas fa-undo"></i> Restaurar</button><button onclick="deletePerma('${escHtml(i.id)}')" class="btn-delete" title="Excluir permanente"><i class="fas fa-times"></i></button></div></td></tr>`;
    }).join('')}</tbody></table></div><div style="margin-top:1rem;display:flex;justify-content:flex-end;"><button onclick="esvaziarLixeira()" class="btn-danger"><i class="fas fa-fire"></i> Esvaziar lixeira</button></div>`;
}

async function restaurarImovel(id) {
    if (!db) return;
    try {
        const doc = await db.collection('lixeira').doc(id).get();
        if (!doc.exists) { showToast('Item não encontrado', 'error'); return; }
        const data = doc.data(); delete data.deletedAt; delete data.originalId;
        await db.collection('imoveis').doc(id).set(data);
        await db.collection('lixeira').doc(id).delete();
        showToast('Imóvel restaurado! ✅');
    } catch (e) { console.error(e); showToast('Erro ao restaurar', 'error'); }
}

function deletePerma(id) {
    deleteId = id;
    document.getElementById('delete-modal').classList.add('active');
    const p = document.querySelector('#delete-modal .modal-confirm p');
    if (p) p.textContent = 'Excluir permanentemente da lixeira? Esta ação não pode ser desfeita.';
    const btn = document.getElementById('confirm-delete-fn'); if (btn) btn.dataset.mode = 'perma';
}

function esvaziarLixeira() {
    if (!lixeiraData.length) { showToast('Lixeira já está vazia'); return; }
    document.getElementById('delete-modal').classList.add('active');
    const p = document.querySelector('#delete-modal .modal-confirm p');
    if (p) p.textContent = `Excluir permanentemente todos os ${lixeiraData.length} imóvel(is) da lixeira?`;
    const btn = document.getElementById('confirm-delete-fn'); if (btn) btn.dataset.mode = 'empty';
}

async function confirmDelete() {
    const btn = document.getElementById('confirm-delete-fn');
    const mode = btn?.dataset.mode || 'perma';
    try {
        if (mode === 'empty') {
            const batch = db.batch(); lixeiraData.forEach(i => batch.delete(db.collection('lixeira').doc(i.id)));
            await batch.commit(); showToast('Lixeira esvaziada.');
        } else if (mode === 'revogar' && deleteId) {
            await confirmarRevogacao(deleteId);
        } else if (deleteId) {
            await db.collection('lixeira').doc(deleteId).delete(); showToast('Excluído permanentemente.');
        }
        closeDeleteModal();
    } catch (e) { showToast('Erro ao excluir', 'error'); }
}

function closeDeleteModal() {
    deleteId = null; document.getElementById('delete-modal').classList.remove('active');
    const p = document.querySelector('#delete-modal .modal-confirm p');
    const h3 = document.querySelector('#delete-modal .modal-confirm h3');
    if (p) p.textContent = 'Tem certeza? Esta ação não pode ser desfeita.';
    if (h3) h3.textContent = 'Confirmar Ação';
    const btn = document.getElementById('confirm-delete-fn');
    if (btn) btn.dataset.mode = 'perma';
}

// ========== RELATÓRIO DE VISITAS ==========
let visitasFilter = { page: '', period: '14' };

async function loadVisitas() {
    if (!db) return;
    const loading = document.getElementById('visitas-loading');
    const content = document.getElementById('visitas-content');
    if (loading) loading.style.display = 'flex'; if (content) content.style.display = 'none';
    try {
        const snap = await db.collection('visitas').orderBy('timestamp', 'desc').get();
        visitasData = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        renderVisitasReport(visitasData);
        if (loading) loading.style.display = 'none'; if (content) content.style.display = 'block';
    } catch (e) { console.error(e); showToast('Erro ao carregar visitas', 'error'); if (loading) loading.style.display = 'none'; }
}

function getFilteredVisitas(data) {
    const days = parseInt(visitasFilter.period) || 14;
    const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - days + 1);
    const cutoffStr = cutoff.toISOString().slice(0, 10);
    return data.filter(v => {
        const matchPage = !visitasFilter.page || v.page === visitasFilter.page;
        const matchDate = !v.date || v.date >= cutoffStr;
        return matchPage && matchDate;
    });
}

function parseUA(ua) {
    if (!ua) return { browser: 'Desconhecido', os: 'Desconhecido', device: 'desktop' };
    let browser = 'Outro', os = 'Outro', device = 'desktop';
    if (/Mobi|Android|iPhone|iPad/i.test(ua)) device = /iPad/i.test(ua) ? 'tablet' : 'mobile';
    if (/Chrome\/[0-9]/i.test(ua) && !/Edg|OPR/i.test(ua)) browser = 'Chrome';
    else if (/Firefox\//i.test(ua)) browser = 'Firefox';
    else if (/Safari\//i.test(ua) && !/Chrome/i.test(ua)) browser = 'Safari';
    else if (/Edg\//i.test(ua)) browser = 'Edge';
    else if (/OPR\//i.test(ua)) browser = 'Opera';
    if (/Windows/i.test(ua)) os = 'Windows';
    else if (/Mac OS X/i.test(ua) && !/iPhone|iPad/i.test(ua)) os = 'macOS';
    else if (/iPhone/i.test(ua)) os = 'iOS';
    else if (/iPad/i.test(ua)) os = 'iPadOS';
    else if (/Android/i.test(ua)) os = 'Android';
    else if (/Linux/i.test(ua)) os = 'Linux';
    return { browser, os, device };
}

/** Família do aparelho (alinha ao tracker.js) — fallback para registros antigos sem deviceFamily */
function inferDeviceFamily(ua) {
    if (!ua) return '—';
    if (/iPhone/i.test(ua)) return 'iPhone';
    if (/iPad/i.test(ua)) return 'iPad';
    if (/iPod/i.test(ua)) return 'iPod';
    if (/Android/i.test(ua)) return 'Android';
    if (/Windows/i.test(ua)) return 'Windows';
    if (/CrOS/i.test(ua)) return 'Chrome OS';
    if (/Mac OS X/i.test(ua)) return 'Mac';
    if (/Ubuntu/i.test(ua)) return 'Ubuntu';
    if (/Linux/i.test(ua)) return 'Linux';
    return 'Outro';
}

function deviceCategoryFromVisit(v, p) {
    const dt = String(v.deviceType || '').toLowerCase();
    if (dt.includes('smartphone') || dt.includes('iphone')) return 'mobile';
    if (dt.includes('tablet') || dt.includes('ipad')) return 'tablet';
    if (dt.includes('tv')) return 'desktop';
    return p.device;
}

function deviceIconHTML(device) {
    if (device === 'mobile') return '<i class="fas fa-mobile-alt" style="color:var(--accent)"></i>';
    if (device === 'tablet') return '<i class="fas fa-tablet-alt" style="color:var(--purple)"></i>';
    return '<i class="fas fa-desktop" style="color:var(--green)"></i>';
}

function pageColor(page) {
    const p = (page || '').toLowerCase()
        .replace(/[àáâãä]/g, 'a').replace(/[èéêë]/g, 'e')
        .replace(/[ìíîï]/g, 'i').replace(/[òóôõö]/g, 'o')
        .replace(/[ùúûü]/g, 'u');
    if (p === 'inicio' || p === 'in') return '#3b82f6';
    if (p.startsWith('im')) return '#22c55e';
    if (p.startsWith('co')) return '#f59e0b';
    return '#94a3b8';
}

function pageBadge(page) {
    const hex = pageColor(page);
    const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
    return `<span style="background:rgba(${r},${g},${b},.2);color:${hex};padding:.2rem .65rem;border-radius:99px;font-size:.72rem;font-weight:700;display:inline-block;">${page}</span>`;
}

function formatTimestamp(ts) {
    if (!ts) return '—';
    const d = ts.toDate ? ts.toDate() : new Date(ts.seconds ? ts.seconds * 1000 : ts);
    return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function renderVisitasReport(data) {
    const el = document.getElementById('visitas-content');
    if (!el) return;

    if (!data.length) {
        el.innerHTML = `
        <div class="empty-state">
            <i class="fas fa-chart-line"></i>
            <h3>Nenhuma visita registrada</h3>
            <p>Aguarde visitantes acessarem o site.</p>
        </div>`;
        return;
    }

    const filtered = getFilteredVisitas(data);
    const hoje = new Date().toISOString().slice(0, 10);
    const ontemStr = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    const days = parseInt(visitasFilter.period) || 14;

    // KPIs
    const uniqueFiltered = new Set(filtered.map(v => v.deviceId)).size;
    const visitasHoje = data.filter(v => v.date === hoje).length;
    const visitasOntem = data.filter(v => v.date === ontemStr).length;
    const porDia = {};
    for (let i = days - 1; i >= 0; i--) {
        const d = new Date(); d.setDate(d.getDate() - i);
        porDia[d.toISOString().slice(0, 10)] = 0;
    }
    filtered.forEach(v => { if (v.date && porDia.hasOwnProperty(v.date)) porDia[v.date]++; });
    const diasAtivos = Object.values(porDia).filter(v => v > 0).length;
    const mediaDiaria = diasAtivos ? Math.round(filtered.length / diasAtivos) : 0;
    const maxDia = Math.max(...Object.values(porDia), 1);

    // Distribuições
    const browsers = {}, oss = {}, devices = { mobile: 0, tablet: 0, desktop: 0 };
    const seenDev = new Set();
    const porPagina = {};
    const families = {};
    filtered.forEach(v => {
        const p = parseUA(v.userAgent);
        const cat = deviceCategoryFromVisit(v, p);
        devices[cat]++;
        const osKey = v.os || p.os;
        oss[osKey] = (oss[osKey] || 0) + 1;
        const fam = v.deviceFamily || inferDeviceFamily(v.userAgent);
        families[fam] = (families[fam] || 0) + 1;
        porPagina[v.page] = (porPagina[v.page] || 0) + 1;
        if (!seenDev.has(v.deviceId)) {
            seenDev.add(v.deviceId);
            browsers[p.browser] = (browsers[p.browser] || 0) + 1;
        }
    });

    // Heatmap por hora
    const porHora = Array(24).fill(0);
    filtered.forEach(v => {
        try {
            const ts = v.timestamp;
            const d = ts?.toDate ? ts.toDate() : (ts?.seconds ? new Date(ts.seconds * 1000) : null);
            if (d) porHora[d.getHours()]++;
        } catch (_) { }
    });
    const maxHora = Math.max(...porHora, 1);

    const allPages = [...new Set(data.map(v => v.page))];
    const totalVisits = filtered.length;

    // Trend hoje vs ontem
    const trendHtml = visitasOntem === 0
        ? `<span class="vkpi-trend trend-eq">— sem dados ontem</span>`
        : visitasHoje > visitasOntem
            ? `<span class="vkpi-trend trend-up"><i class="fas fa-arrow-up" style="font-size:.55rem;"></i> +${visitasHoje - visitasOntem} vs ontem</span>`
            : visitasHoje < visitasOntem
                ? `<span class="vkpi-trend trend-dn"><i class="fas fa-arrow-down" style="font-size:.55rem;"></i> ${visitasHoje - visitasOntem} vs ontem</span>`
                : `<span class="vkpi-trend trend-eq">= igual a ontem</span>`;

    el.innerHTML = `
    <div class="visitas-filters-bar">
        <label><i class="fas fa-filter"></i> Filtros</label>
        <select class="vf-select" onchange="visitasFilter.page=this.value;renderVisitasReport(visitasData)">
            <option value="">Todas as páginas</option>
            ${allPages.map(p => `<option value="${p}" ${visitasFilter.page === p ? 'selected' : ''}>${p}</option>`).join('')}
        </select>
        <select class="vf-select" onchange="visitasFilter.period=this.value;renderVisitasReport(visitasData)">
            <option value="7"  ${visitasFilter.period === '7' ? 'selected' : ''}>7 dias</option>
            <option value="14" ${visitasFilter.period === '14' ? 'selected' : ''}>14 dias</option>
            <option value="30" ${visitasFilter.period === '30' ? 'selected' : ''}>30 dias</option>
        </select>
        <span class="visitas-count-chip">${filtered.length} registros</span>
    </div>

    <div class="visitas-kpi-grid">
        <div class="vkpi-card">
            <div class="vkpi-icon" style="background:var(--accent-soft);color:var(--accent);"><i class="fas fa-eye"></i></div>
            <div class="vkpi-value">${totalVisits.toLocaleString('pt-BR')}</div>
            <div class="vkpi-label">Visitas no período</div>
        </div>
        <div class="vkpi-card">
            <div class="vkpi-icon" style="background:var(--green-soft);color:var(--green);"><i class="fas fa-users"></i></div>
            <div class="vkpi-value">${uniqueFiltered}</div>
            <div class="vkpi-label">Dispositivos únicos</div>
        </div>
        <div class="vkpi-card">
            <div class="vkpi-icon" style="background:var(--purple-soft);color:var(--purple);"><i class="fas fa-calendar-day"></i></div>
            <div class="vkpi-value">${visitasHoje}</div>
            <div class="vkpi-label">Hoje</div>
            ${trendHtml}
        </div>
        <div class="vkpi-card">
            <div class="vkpi-icon" style="background:var(--amber-soft);color:var(--amber);"><i class="fas fa-chart-line"></i></div>
            <div class="vkpi-value">${mediaDiaria}</div>
            <div class="vkpi-label">Média diária</div>
        </div>
        <div class="vkpi-card">
            <div class="vkpi-icon" style="background:rgba(239,68,68,.1);color:var(--red);"><i class="fas fa-mobile-alt"></i></div>
            <div class="vkpi-value">${devices.mobile}</div>
            <div class="vkpi-label">Acessos mobile</div>
        </div>
        <div class="vkpi-card">
            <div class="vkpi-icon" style="background:var(--accent-soft);color:var(--accent);"><i class="fas fa-desktop"></i></div>
            <div class="vkpi-value">${devices.desktop}</div>
            <div class="vkpi-label">Acessos desktop</div>
        </div>
    </div>

    <div class="dashboard-card" style="margin-bottom:1.2rem;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem;flex-wrap:wrap;gap:.5rem;">
            <h3><i class="fas fa-chart-bar"></i> Visitas por dia — últimos ${days} dias</h3>
            <span style="font-size:.72rem;color:var(--text-muted);">pico: <strong style="color:var(--accent);">${maxDia}</strong></span>
        </div>
        <div class="visits-timeline">
            ${Object.entries(porDia).map(([date, count]) => {
        const d = new Date(date + 'T12:00:00');
        const label = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
        const isToday = date === hoje;
        const pct = Math.max((count / maxDia) * 100, count > 0 ? 4 : 1);
        return `<div class="vt-col">
                    <div class="vt-bar-wrap">
                        <div class="vt-bar" style="height:${pct}%;${isToday ? 'background:linear-gradient(180deg,var(--accent) 0%,rgba(59,130,246,.4) 100%);box-shadow:0 0 10px var(--accent-glow);' : ''}" title="${count} em ${label}"></div>
                    </div>
                    <div class="vt-count" style="${isToday ? 'color:var(--accent);' : ''}">${count > 0 ? count : ''}</div>
                    <div class="vt-label" style="${isToday ? 'color:var(--accent);font-weight:700;' : ''}">${label}</div>
                </div>`;
    }).join('')}
        </div>
    </div>

    <div class="dashboard-card" style="margin-bottom:1.2rem;">
        <h3 style="margin-bottom:.8rem;"><i class="fas fa-clock"></i> Horários mais ativos</h3>
        <div class="hh-label"><span>0h</span><span>6h</span><span>12h</span><span>18h</span><span>23h</span></div>
        <div class="hour-heatmap">
            ${porHora.map((count, h) => {
        const pct = count / maxHora;
        const alpha = count === 0 ? '.06' : (0.15 + pct * 0.85).toFixed(2);
        return `<div class="hh-cell" style="background:rgba(59,130,246,${alpha});" title="${h}h — ${count} visitas"></div>`;
    }).join('')}
        </div>
        <div style="display:flex;align-items:center;gap:.5rem;margin-top:.55rem;">
            <span style="font-size:.62rem;color:var(--text-muted);">Menos</span>
            ${['.07', '.2', '.4', '.65', '.9'].map(a => `<div style="width:16px;height:10px;border-radius:3px;background:rgba(59,130,246,${a});"></div>`).join('')}
            <span style="font-size:.62rem;color:var(--text-muted);">Mais</span>
        </div>
    </div>

    <div class="dist-cards-row">
        <div class="dist-card">
            <div class="dist-card-title"><i class="fas fa-file-alt"></i> Por Página</div>
            ${Object.entries(porPagina).sort((a, b) => b[1] - a[1]).map(([pg, n]) => {
        const c = pageColor(pg);
        return `<div class="dist-row">
                    <div class="dist-label">${pageBadge(pg)}</div>
                    <div class="dist-track"><div class="dist-fill" style="width:${totalVisits ? Math.round((n / totalVisits) * 100) : 0}%;background:${c};"></div></div>
                    <div class="dist-val">${n}</div>
                </div>`;
    }).join('')}
        </div>
        <div class="dist-card">
            <div class="dist-card-title"><i class="fas fa-mobile-alt"></i> Dispositivos</div>
            ${[['desktop', 'Desktop', 'var(--green)'], ['mobile', 'Mobile', 'var(--accent)'], ['tablet', 'Tablet', 'var(--purple)']].map(([k, label, color]) => `
            <div class="dist-row">
                <div class="dist-label" style="color:${color};">${deviceIconHTML(k)} ${label}</div>
                <div class="dist-track"><div class="dist-fill" style="width:${totalVisits ? Math.round((devices[k] / totalVisits) * 100) : 0}%;background:${color};opacity:.75;"></div></div>
                <div class="dist-val">${devices[k]}</div>
            </div>`).join('')}
        </div>
        <div class="dist-card">
            <div class="dist-card-title"><i class="fas fa-globe"></i> Navegadores</div>
            ${Object.entries(browsers).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([br, n]) => `
            <div class="dist-row">
                <div class="dist-label">${br}</div>
                <div class="dist-track"><div class="dist-fill" style="width:${seenDev.size ? Math.round((n / seenDev.size) * 100) : 0}%;background:var(--accent);opacity:.65;"></div></div>
                <div class="dist-val">${n}</div>
            </div>`).join('')}
        </div>
        <div class="dist-card">
            <div class="dist-card-title"><i class="fas fa-laptop"></i> Sistemas (detalhe)</div>
            ${Object.entries(oss).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([os, n]) => `
            <div class="dist-row">
                <div class="dist-label">${os}</div>
                <div class="dist-track"><div class="dist-fill" style="width:${totalVisits ? Math.round((n / totalVisits) * 100) : 0}%;background:var(--purple);opacity:.7;"></div></div>
                <div class="dist-val">${n}</div>
            </div>`).join('')}
        </div>
        <div class="dist-card">
            <div class="dist-card-title"><i class="fas fa-microchip"></i> Família do aparelho</div>
            ${Object.entries(families).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([fam, n]) => `
            <div class="dist-row">
                <div class="dist-label">${fam}</div>
                <div class="dist-track"><div class="dist-fill" style="width:${totalVisits ? Math.round((n / totalVisits) * 100) : 0}%;background:var(--amber);opacity:.75;"></div></div>
                <div class="dist-val">${n}</div>
            </div>`).join('')}
        </div>
    </div>

    <div class="visits-table-wrap">
        <div class="visits-table-header">
            <h3><i class="fas fa-list-ul"></i> Registros individuais</h3>
            <span class="vt-count-badge">${filtered.length} entradas${filtered.length > 100 ? ' · mostrando 100' : ''}</span>
        </div>
        <div style="overflow-x:auto;">
        <table class="vt-table">
            <thead><tr>
                <th>#</th><th>Data / Hora</th><th>Página</th><th>Tipo</th><th>Família / SO</th><th>Navegador</th><th>Device ID</th>
            </tr></thead>
            <tbody>
                ${filtered.slice(0, 100).map((v, i) => {
        const p = parseUA(v.userAgent);
        const cat = deviceCategoryFromVisit(v, p);
        const dtype = v.deviceType || (cat === 'mobile' ? 'Smartphone' : cat === 'tablet' ? 'Tablet' : 'Desktop');
        const fam = v.deviceFamily || inferDeviceFamily(v.userAgent);
        const osShow = v.os || p.os;
        return `<tr>
                        <td style="color:var(--text-muted);">${i + 1}</td>
                        <td style="white-space:nowrap;">${formatTimestamp(v.timestamp)}</td>
                        <td>${pageBadge(v.page || '—')}</td>
                        <td>${deviceIconHTML(cat)} <span style="color:var(--text-secondary);margin-left:.3rem;">${dtype}</span></td>
                        <td style="color:var(--text-muted);"><strong style="color:var(--text-primary);">${fam}</strong> · ${osShow}</td>
                        <td style="color:var(--text-muted);">${p.browser}</td>
                        <td style="font-family:monospace;font-size:.7rem;color:var(--text-muted);" title="${v.deviceId || ''}">${(v.deviceId || '—').slice(0, 20)}…</td>
                    </tr>`;
    }).join('')}
                ${filtered.length > 100 ? `<tr><td colspan="7" style="text-align:center;padding:1rem;color:var(--text-muted);font-size:.78rem;">… e mais ${filtered.length - 100} registros</td></tr>` : ''}
            </tbody>
        </table>
        </div>
    </div>

    <div style="display:flex;justify-content:flex-end;gap:.7rem;flex-wrap:wrap;margin-top:.5rem;">
        <button onclick="exportarVisitas()" class="btn-secondary"><i class="fas fa-file-export" style="color:var(--accent)"></i> Exportar CSV</button>
        <button onclick="limparVisitas()" class="btn-danger" style="opacity:.75;"><i class="fas fa-broom"></i> Limpar dados</button>
    </div>`;
}

async function limparVisitas() {
    if (!confirm('Limpar TODOS os dados de visitas? Esta ação não pode ser desfeita.')) return;
    try {
        const snap = await db.collection('visitas').get();
        const batch = db.batch(); snap.docs.forEach(d => batch.delete(d.ref)); await batch.commit();
        showToast('Dados apagados.'); loadVisitas();
    } catch (e) { showToast('Erro ao limpar', 'error'); }
}

function exportarVisitas() {
    if (!visitasData.length) { showToast('Nenhum dado para exportar', 'error'); return; }
    const header = 'Data,Página,Família,Tipo,SO,Navegador,Dispositivo ID,User Agent\n';
    const rows = visitasData.map(v => {
        const p = parseUA(v.userAgent);
        const fam = v.deviceFamily || inferDeviceFamily(v.userAgent);
        const dtype = v.deviceType || (deviceCategoryFromVisit(v, p) === 'mobile' ? 'Smartphone' : deviceCategoryFromVisit(v, p) === 'tablet' ? 'Tablet' : 'Desktop');
        const os = v.os || p.os;
        return `"${v.date || ''}","${v.page || ''}","${fam}","${dtype}","${os}","${p.browser}","${v.deviceId || ''}","${(v.userAgent || '').replace(/"/g, '""')}"`;
    }).join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `visitas-${new Date().toISOString().slice(0, 10)}.csv` });
    a.click(); showToast('CSV exportado!');
}

// ========== ANALYTICS ==========
async function loadAnalytics() {
    if (!db) return;
    if (!imoveisData.length) { try { const snap = await db.collection('imoveis').get(); imoveisData = snap.docs.map(d => ({ id: d.id, ...d.data() })); } catch (e) { return; } }
    const total = imoveisData.length; if (!total) return;
    const precos = imoveisData.map(i => parseFloat(i.preco) || 0).filter(Boolean);
    const areas = imoveisData.map(i => parseFloat(i.area) || 0).filter(Boolean);
    setEl('analytics-total', total); setEl('analytics-maior-preco', precos.length ? 'R$ ' + Math.max(...precos).toLocaleString('pt-BR') : '—');
    setEl('analytics-menor-preco', precos.length ? 'R$ ' + Math.min(...precos).toLocaleString('pt-BR') : '—');
    setEl('analytics-media-area', areas.length ? Math.round(areas.reduce((s, a) => s + a, 0) / areas.length) + ' m²' : '—');
    renderBairrosChart('analytics-bairros-chart');
    const pq = {}; imoveisData.forEach(i => { const q = i.quartos || '?'; if (!pq[q]) pq[q] = []; pq[q].push(parseFloat(i.preco) || 0); });
    const qEl = document.getElementById('analytics-quartos-list');
    if (qEl) qEl.innerHTML = Object.entries(pq).sort((a, b) => Number(a[0]) - Number(b[0])).map(([q, ps]) => { const m = Math.round(ps.reduce((s, p) => s + p, 0) / ps.length); return `<div class="quartos-item"><span class="quartos-label"><i class="fas fa-bed" style="margin-right:.4rem;color:var(--text-muted)"></i>${q} quarto${q > 1 ? 's' : ''}</span><span class="quartos-value">R$ ${m.toLocaleString('pt-BR')}</span></div>`; }).join('');
    const topCaros = [...imoveisData].sort((a, b) => (parseFloat(b.preco) || 0) - (parseFloat(a.preco) || 0)).slice(0, 3);
    const topArea = [...imoveisData].sort((a, b) => (parseFloat(b.area) || 0) - (parseFloat(a.area) || 0)).slice(0, 3);
    renderTopList('analytics-top-caros', topCaros, 'preco'); renderTopList('analytics-top-area', topArea, 'area');
}

function renderTopList(id, list, tipo) {
    const el = document.getElementById(id); if (!el) return;
    const fb = _adminFallbackThumb('Foto');
    el.innerHTML = list.map(i => {
        const precoTxt = window.LBHelpers ? window.LBHelpers.formatPropertyPrice(i).display : ('R$ ' + Number(i.preco || 0).toLocaleString('pt-BR'));
        return `<div class="recent-item"><img src="${escHtml(i.imagem || fb)}" referrerpolicy="no-referrer" onerror="if(window.LBHelpers) window.LBHelpers.applyImageFallback(this,'property','Foto')"><div class="recent-info"><strong>${escHtml(i.titulo || '')}</strong><span>${escHtml(i.bairro || '')}</span></div><span class="recent-price">${tipo === 'preco' ? escHtml(precoTxt) : (i.area || 0) + ' m²'}</span></div>`;
    }).join('');
}

// ========== SEGURANÇA & HISTÓRICO DE LOGINS ==========

// Timer ao vivo para countdown da sessão
let _segurancaLiveTimer = null;

function startSessaoCountdown() {
    stopSessaoCountdown();
    _segurancaLiveTimer = setInterval(() => {
        const el = document.getElementById('sessao-countdown');
        const barEl = document.getElementById('sessao-progress-bar');
        const statusEl = document.getElementById('sessao-status-live');
        if (!el) { stopSessaoCountdown(); return; }
        const sessionStart = parseInt(localStorage.getItem(SESSION_KEY) || Date.now());
        const expires = sessionStart + SESSION_DURATION_MS;
        const remaining = expires - Date.now();
        const elapsed = Date.now() - sessionStart;
        const pct = Math.max(0, Math.min(100, (remaining / SESSION_DURATION_MS) * 100));
        if (remaining <= 0) {
            el.textContent = 'Expirada';
            el.style.color = 'var(--red)';
            if (barEl) { barEl.style.width = '0%'; barEl.style.background = 'var(--red)'; }
            stopSessaoCountdown();
            return;
        }
        const h = Math.floor(remaining / 3600000);
        const m = Math.floor((remaining % 3600000) / 60000);
        const s = Math.floor((remaining % 60000) / 1000);
        el.textContent = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
        el.style.color = h < 1 ? 'var(--amber)' : 'var(--green)';
        if (barEl) {
            barEl.style.width = pct + '%';
            barEl.style.background = h < 1 ? 'var(--amber)' : 'var(--green)';
        }
        if (statusEl) {
            const elapsedH = Math.floor(elapsed / 3600000);
            const elapsedM = Math.floor((elapsed % 3600000) / 60000);
            statusEl.textContent = `Sessão ativa há ${elapsedH}h ${elapsedM}min`;
        }
    }, 1000);
}

function stopSessaoCountdown() {
    if (_segurancaLiveTimer) { clearInterval(_segurancaLiveTimer); _segurancaLiveTimer = null; }
}

async function loadSeguranca() {
    if (!db) return;
    stopSessaoCountdown();
    const loading = document.getElementById('seguranca-loading');
    const content = document.getElementById('seguranca-content');
    if (loading) loading.style.display = 'flex';
    if (content) content.style.display = 'none';

    try {
        await marcarSessoesExpiradas();
        const snap = await db.collection('login_historico')
            .orderBy('loginAt', 'desc').limit(50).get();
        const logins = snap.docs.map(d => ({ _docId: d.id, ...d.data() }));

        if (loading) loading.style.display = 'none';
        if (content) { content.style.display = 'block'; renderSeguranca(logins); }

        const suspeitos = logins.filter(l => l.status === 'suspeito').length;
        const badge = document.getElementById('badge-seguranca');
        if (badge) { badge.style.display = suspeitos > 0 ? '' : 'none'; badge.textContent = suspeitos > 0 ? suspeitos : '!'; }

        // Inicia o countdown ao vivo após renderizar
        startSessaoCountdown();
    } catch (e) {
        if (loading) loading.style.display = 'none';
        if (content) { content.style.display = 'block'; content.innerHTML = '<div class="empty-state"><i class="fas fa-shield-alt"></i><h3>Erro ao carregar</h3><p>' + e.message + '</p></div>'; }
        console.error('loadSeguranca:', e);
    }
}

async function marcarSessoesExpiradas() {
    try {
        const agora = firebase.firestore.Timestamp.now();
        const snap = await db.collection('login_historico')
            .where('status', '==', 'ativo').where('expiresAt', '<', agora).get();
        const batch = db.batch();
        snap.docs.forEach(d => batch.update(d.ref, { status: 'expirado' }));
        if (snap.size > 0) await batch.commit();
    } catch (_) { }
}

function riskBadge(score) {
    if (score >= 50) return `<span style="background:rgba(239,68,68,.2);color:#ef4444;padding:.2rem .7rem;border-radius:20px;font-size:.72rem;font-weight:700;display:inline-flex;align-items:center;gap:.3rem;"><i class="fas fa-exclamation-triangle"></i> RISCO ALTO (${score})</span>`;
    if (score >= 25) return `<span style="background:rgba(245,158,11,.2);color:#f59e0b;padding:.2rem .7rem;border-radius:20px;font-size:.72rem;font-weight:700;display:inline-flex;align-items:center;gap:.3rem;"><i class="fas fa-shield-alt"></i> RISCO MÉDIO (${score})</span>`;
    return `<span style="background:rgba(34,197,94,.15);color:#22c55e;padding:.2rem .7rem;border-radius:20px;font-size:.72rem;font-weight:700;display:inline-flex;align-items:center;gap:.3rem;"><i class="fas fa-check-shield"></i> Baixo (${score})</span>`;
}

function statusLoginBadge(status) {
    const map = {
        ativo: { bg: 'rgba(34,197,94,.15)', color: '#22c55e', label: '🟢 Ativo' },
        encerrado: { bg: 'rgba(148,163,184,.15)', color: '#94a3b8', label: '⚪ Encerrado' },
        expirado: { bg: 'rgba(245,158,11,.15)', color: '#f59e0b', label: '🟡 Expirado' },
        suspeito: { bg: 'rgba(239,68,68,.15)', color: '#ef4444', label: '🔴 Suspeito' },
        removido: { bg: 'rgba(239,68,68,.2)', color: '#ef4444', label: '🚫 Removido' },
    };
    const s = map[status] || map.encerrado;
    return `<span style="background:${s.bg};color:${s.color};padding:.2rem .65rem;border-radius:20px;font-size:.72rem;font-weight:700;white-space:nowrap;">${s.label}</span>`;
}

function deviceIcon(device) {
    if (!device) return '💻';
    const d = device.toLowerCase();
    if (d.includes('smartphone') || d.includes('iphone')) return '📱';
    if (d.includes('tablet') || d.includes('ipad')) return '📲';
    if (d.includes('tv')) return '📺';
    return '💻';
}

function renderSeguranca(logins) {
    const content = document.getElementById('seguranca-content');
    if (!content) return;
    const sessionStart = localStorage.getItem(SESSION_KEY);
    const currentLoginId = currentUser ? currentUser.uid + '_' + sessionStart : null;
    const total = logins.length;
    const ativos = logins.filter(l => l.status === 'ativo').length;
    const suspeitos = logins.filter(l => l.status === 'suspeito').length;

    content.innerHTML = `
    <div class="seguranca-dashboard">
    <div class="stats-grid seguranca-stats">
        <div class="stat-card">
            <div class="stat-icon blue"><i class="fas fa-history"></i></div>
            <div class="stat-info"><span class="stat-value">${total}</span><span class="stat-label">Logins registrados</span></div>
        </div>
        <div class="stat-card">
            <div class="stat-icon green"><i class="fas fa-check-circle"></i></div>
            <div class="stat-info"><span class="stat-value">${ativos}</span><span class="stat-label">Sessões ativas</span></div>
        </div>
        <div class="stat-card">
            <div class="stat-icon" style="background:var(--red-soft);color:var(--red);"><i class="fas fa-exclamation-triangle"></i></div>
            <div class="stat-info"><span class="stat-value" style="color:${suspeitos > 0 ? 'var(--red)' : 'inherit'}">${suspeitos}</span><span class="stat-label">Suspeitos marcados</span></div>
        </div>
        <div class="stat-card">
            <div class="stat-icon amber"><i class="fas fa-clock"></i></div>
            <div class="stat-info"><span class="stat-value" style="font-size:.85rem;">${logins[0]?.loginAtStr || '—'}</span><span class="stat-label">Último acesso</span></div>
        </div>
    </div>

    <!-- SESSÃO ATUAL COM COUNTDOWN AO VIVO -->
    <div class="dashboard-card sessao-atual-card" style="margin-bottom:1.5rem;">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:.8rem;margin-bottom:1.1rem;">
            <div style="display:flex;align-items:center;gap:.6rem;">
                <span style="width:9px;height:9px;border-radius:50%;background:var(--green);box-shadow:0 0 8px var(--green);animation:pulse 1.5s infinite;display:inline-block;flex-shrink:0;"></span>
                <h3 style="margin:0;">Sessão Atual</h3>
            </div>
            <div style="display:flex;align-items:center;gap:.8rem;flex-wrap:wrap;">
                <span id="sessao-status-live" style="font-size:.75rem;color:var(--text-muted);"></span>
                <div style="display:flex;align-items:center;gap:.5rem;background:var(--bg-elevated);border:1px solid var(--border);border-radius:8px;padding:.3rem .8rem;">
                    <i class="fas fa-hourglass-half" style="color:var(--green);font-size:.8rem;"></i>
                    <span style="font-size:.72rem;color:var(--text-muted);">expira em</span>
                    <span id="sessao-countdown" style="font-size:1rem;font-weight:700;font-family:monospace;color:var(--green);min-width:70px;">—</span>
                </div>
            </div>
        </div>
        <!-- Barra de progresso da sessão -->
        <div style="background:var(--bg-elevated);border-radius:99px;height:4px;margin-bottom:1.1rem;overflow:hidden;">
            <div id="sessao-progress-bar" style="height:100%;border-radius:99px;background:var(--green);transition:width .9s linear;width:100%;"></div>
        </div>
        ${renderSessaoAtualCompleto()}
    </div>

    <div class="seguranca-toolbar">
        <button type="button" onclick="encerrarTodasSessoes()" class="btn-danger seguranca-toolbar-btn">
            <i class="fas fa-ban"></i> Encerrar outras sessões
        </button>
        <button type="button" onclick="limparHistoricoAntigo()" class="btn-secondary seguranca-toolbar-btn" title="Apaga todos os registros de login, exceto a sessão aberta agora">
            <i class="fas fa-broom"></i> Limpar histórico (mantém sessão atual)
        </button>
        <button type="button" onclick="loadSeguranca()" class="btn-secondary seguranca-toolbar-btn">
            <i class="fas fa-sync-alt"></i> Atualizar
        </button>
    </div>

    <div class="seguranca-legend">
        <span class="seguranca-legend-title">Status</span>
        ${statusLoginBadge('ativo')} ${statusLoginBadge('expirado')} ${statusLoginBadge('encerrado')} ${statusLoginBadge('suspeito')} ${statusLoginBadge('removido')}
    </div>

    <div class="seguranca-historico">
        ${logins.map(l => renderLoginCard(l, currentLoginId)).join('')}
    </div>
    </div>`;
}

function renderSessaoAtualCompleto() {
    const sessionStart = parseInt(localStorage.getItem(SESSION_KEY) || Date.now());
    const ua = navigator.userAgent;
    // Pega IP/localização do registro salvo no Firestore (se disponível)
    const sessionId = currentUser ? currentUser.uid + '_' + localStorage.getItem(SESSION_KEY) : null;
    // Tenta pegar dados do login atual da imoveisData (já carregado)
    return `
    <div class="login-hist-grid">
        <div class="seguranca-info-item">
            <span class="seguranca-info-label"><i class="fas fa-user"></i> Usuário</span>
            <span class="seguranca-info-val">${currentUser?.email || '—'}</span>
        </div>
        <div class="seguranca-info-item">
            <span class="seguranca-info-label"><i class="fas fa-sign-in-alt"></i> Entrada</span>
            <span class="seguranca-info-val">${new Date(sessionStart).toLocaleString('pt-BR')}</span>
        </div>
        <div class="seguranca-info-item">
            <span class="seguranca-info-label"><i class="fas fa-calendar-times"></i> Expira em</span>
            <span class="seguranca-info-val">${new Date(sessionStart + SESSION_DURATION_MS).toLocaleString('pt-BR')}</span>
        </div>
        <div class="seguranca-info-item">
            <span class="seguranca-info-label"><i class="fas fa-globe"></i> Navegador</span>
            <span class="seguranca-info-val">${detectBrowser(ua)} ${detectBrowserVersion(ua)}</span>
        </div>
        <div class="seguranca-info-item">
            <span class="seguranca-info-label"><i class="fas fa-desktop"></i> Sistema</span>
            <span class="seguranca-info-val">${detectOS(ua)}</span>
        </div>
        <div class="seguranca-info-item">
            <span class="seguranca-info-label"><i class="fas fa-mobile-alt"></i> Dispositivo</span>
            <span class="seguranca-info-val">${detectDevice(ua)}</span>
        </div>
        <div class="seguranca-info-item">
            <span class="seguranca-info-label"><i class="fas fa-expand-arrows-alt"></i> Tela / Janela</span>
            <span class="seguranca-info-val">${screen.width}×${screen.height} / ${window.innerWidth}×${window.innerHeight}</span>
        </div>
        <div class="seguranca-info-item">
            <span class="seguranca-info-label"><i class="fas fa-clock"></i> Fuso horário</span>
            <span class="seguranca-info-val">${Intl.DateTimeFormat().resolvedOptions().timeZone}</span>
        </div>
        <div class="seguranca-info-item">
            <span class="seguranca-info-label"><i class="fas fa-language"></i> Idioma</span>
            <span class="seguranca-info-val">${navigator.language}</span>
        </div>
        <div class="seguranca-info-item">
            <span class="seguranca-info-label"><i class="fas fa-microchip"></i> CPU cores</span>
            <span class="seguranca-info-val">${navigator.hardwareConcurrency || '—'}</span>
        </div>
        <div class="seguranca-info-item">
            <span class="seguranca-info-label"><i class="fas fa-memory"></i> RAM</span>
            <span class="seguranca-info-val">${navigator.deviceMemory ? navigator.deviceMemory + ' GB' : '—'}</span>
        </div>
        <div class="seguranca-info-item" id="sessao-ip-box">
            <span class="seguranca-info-label"><i class="fas fa-network-wired"></i> IP / Localização</span>
            <span class="seguranca-info-val" style="color:var(--text-muted);font-size:.72rem;">Carregando...</span>
        </div>
    </div>`;
}

// Carrega IP da sessão atual de forma assíncrona após renderizar
async function carregarIPSessaoAtual() {
    const box = document.getElementById('sessao-ip-box');
    if (!box) return;
    // Primeiro tenta buscar do Firestore (registro de login)
    if (db && currentUser) {
        try {
            const sessionStart = localStorage.getItem(SESSION_KEY);
            const loginId = currentUser.uid + '_' + sessionStart;
            const doc = await db.collection('login_historico').doc(loginId).get();
            if (doc.exists) {
                const d = doc.data();
                if (d.ip && d.ip !== '—') {
                    const loc = [d.cidade, d.regiao, d.pais].filter(x => x && x !== '—').join(', ');
                    box.querySelector('.seguranca-info-val').innerHTML = `
                        <strong style="font-size:.82rem;">${d.ip}</strong>
                        ${d.isProxy && d.isProxy.includes('SIM') ? '<span style="color:var(--red);font-size:.7rem;margin-left:.3rem;">⚠️ Proxy/VPN</span>' : ''}
                        <br><span style="font-size:.72rem;color:var(--text-muted);">${loc || '—'}</span>
                        <br><span style="font-size:.7rem;color:var(--text-muted);">${d.isp || '—'}</span>
                        ${d.ip !== '—' ? '<a href="https://ipinfo.io/' + d.ip + '" target="_blank" style="font-size:.68rem;color:var(--accent);display:block;margin-top:.2rem;"><i class="fas fa-external-link-alt"></i> Ver detalhes</a>' : ''}
                    `;
                    return;
                }
            }
        } catch (_) { }
    }
    // Fallback: busca ao vivo
    try {
        const r = await fetch('https://api.ipify.org?format=json');
        const d = await r.json();
        const ip = d.ip || '—';
        box.querySelector('.seguranca-info-val').innerHTML = `<strong>${ip}</strong> <a href="https://ipinfo.io/${ip}" target="_blank" style="font-size:.68rem;color:var(--accent);"><i class="fas fa-external-link-alt"></i></a>`;
    } catch (_) {
        const val = box.querySelector('.seguranca-info-val');
        if (val) val.textContent = '—';
    }
}

function renderLoginCard(l, currentLoginId) {
    const isCurrentSession = l._docId === currentLoginId || l.sessionId === currentLoginId;
    const isSuspeito = l.status === 'suspeito';
    const risk = l.riskScore || 0;
    const borderColor = isCurrentSession ? 'var(--green)' : isSuspeito ? 'var(--red)' : risk >= 50 ? 'var(--amber)' : 'var(--border)';
    const bgColor = isCurrentSession ? 'rgba(34,197,94,.04)' : isSuspeito ? 'rgba(239,68,68,.04)' : '';
    const loc = [l.cidade, l.regiao, l.pais].filter(x => x && x !== '—').join(', ');

    return `
    <div class="login-hist-card" style="border-left:3px solid ${borderColor};background:${bgColor};">
        <div class="login-hist-header">
            <div style="display:flex;align-items:center;gap:.7rem;flex-wrap:wrap;">
                <span style="font-size:1.5rem;">${deviceIcon(l.device)}</span>
                <div>
                    <div style="font-weight:600;font-size:.88rem;color:var(--text-primary);display:flex;align-items:center;gap:.4rem;flex-wrap:wrap;">
                        ${l.browser || '—'} ${l.browserVer || ''} · ${l.os || '—'}
                        ${isCurrentSession ? '<span style="background:rgba(34,197,94,.2);color:var(--green);font-size:.68rem;padding:.1rem .5rem;border-radius:20px;font-weight:700;">★ Esta sessão</span>' : ''}
                    </div>
                    <div style="font-size:.74rem;color:var(--text-muted);margin-top:.15rem;display:flex;gap:.5rem;flex-wrap:wrap;">
                        <span>${l.device || '—'}</span>
                        ${l.ip && l.ip !== '—' ? `<span>· <strong style="color:var(--text-secondary);">${l.ip}</strong></span>` : ''}
                        ${loc ? `<span>· ${loc}</span>` : ''}
                        <span>· ${l.loginAtStr || '—'}</span>
                    </div>
                </div>
            </div>
            <div style="display:flex;align-items:center;gap:.4rem;flex-wrap:wrap;">
                ${risk > 0 ? riskBadge(risk) : ''}
                ${statusLoginBadge(l.status || 'encerrado')}
                ${!isCurrentSession ? `
                <button onclick="marcarSuspeito('${l._docId}', '${l.status}')" class="btn-secondary" style="padding:.25rem .6rem;font-size:.72rem;gap:.3rem;">
                    <i class="fas fa-${isSuspeito ? 'check' : 'exclamation-triangle'}" style="color:${isSuspeito ? 'var(--green)' : 'var(--amber)'}"></i>
                    ${isSuspeito ? 'Desmarcar' : 'Suspeito'}
                </button>
                <button onclick="revogarAcesso('${l._docId}')" class="btn-danger" style="padding:.25rem .6rem;font-size:.72rem;gap:.3rem;">
                    <i class="fas fa-ban"></i> Revogar
                </button>` : ''}
            </div>
        </div>

        <div class="login-hist-grid">
            <div class="seguranca-info-item"><span class="seguranca-info-label"><i class="fas fa-sign-in-alt"></i> Login em</span><span class="seguranca-info-val">${l.loginAtStr || '—'}</span></div>
            <div class="seguranca-info-item"><span class="seguranca-info-label"><i class="fas fa-sign-out-alt"></i> Logout / Expirou</span><span class="seguranca-info-val">${l.logoutAtStr || l.expiresAtStr || '—'}</span></div>
            <div class="seguranca-info-item">
                <span class="seguranca-info-label"><i class="fas fa-network-wired"></i> Endereço IP</span>
                <span class="seguranca-info-val" style="display:flex;align-items:center;gap:.4rem;flex-wrap:wrap;">
                    <strong>${l.ip || '—'}</strong>
                    ${l.ip && l.ip !== '—' ? `<a href="https://ipinfo.io/${l.ip}" target="_blank" style="color:var(--accent);font-size:.7rem;" title="Ver detalhes do IP"><i class="fas fa-external-link-alt"></i></a>` : ''}
                </span>
            </div>
            <div class="seguranca-info-item"><span class="seguranca-info-label"><i class="fas fa-map-marker-alt"></i> Localização</span><span class="seguranca-info-val">${loc || '—'}${l.cep && l.cep !== '—' ? ' <span style="color:var(--text-muted);font-size:.7rem;">CEP ' + l.cep + '</span>' : ''}</span></div>
            <div class="seguranca-info-item"><span class="seguranca-info-label"><i class="fas fa-wifi"></i> Provedor (ISP)</span><span class="seguranca-info-val">${l.isp || '—'}</span></div>
            <div class="seguranca-info-item"><span class="seguranca-info-label"><i class="fas fa-server"></i> ASN / Org</span><span class="seguranca-info-val" style="font-size:.74rem;">${l.asn || l.org || '—'}</span></div>
            <div class="seguranca-info-item">
                <span class="seguranca-info-label"><i class="fas fa-user-secret"></i> VPN / Proxy</span>
                <span class="seguranca-info-val">${l.vpnSummary || l.isVPN || l.isProxy || '—'}</span>
            </div>
            <div class="seguranca-info-item"><span class="seguranca-info-label"><i class="fas fa-building"></i> Data center</span><span class="seguranca-info-val">${l.isHosting || '—'}</span></div>
            <div class="seguranca-info-item"><span class="seguranca-info-label"><i class="fas fa-signal"></i> Conexão</span><span class="seguranca-info-val">${l.connectionType || '—'} ${l.connectionSpeed && l.connectionSpeed !== '—' ? '· ' + l.connectionSpeed : ''}</span></div>
            <div class="seguranca-info-item"><span class="seguranca-info-label"><i class="fas fa-clock"></i> Fuso horário</span><span class="seguranca-info-val">${l.timezone || '—'}</span></div>
            <div class="seguranca-info-item"><span class="seguranca-info-label"><i class="fas fa-language"></i> Idioma(s)</span><span class="seguranca-info-val">${l.languages || l.language || '—'}</span></div>
            <div class="seguranca-info-item"><span class="seguranca-info-label"><i class="fas fa-expand-arrows-alt"></i> Tela / Janela</span><span class="seguranca-info-val">${l.screenW && l.screenH ? l.screenW + '×' + l.screenH : '—'}${l.viewport ? ' / ' + l.viewport : ''}</span></div>
            <div class="seguranca-info-item"><span class="seguranca-info-label"><i class="fas fa-microchip"></i> CPU cores</span><span class="seguranca-info-val">${l.cores || '—'}</span></div>
            <div class="seguranca-info-item"><span class="seguranca-info-label"><i class="fas fa-memory"></i> RAM</span><span class="seguranca-info-val">${l.ram || '—'}</span></div>
            <div class="seguranca-info-item"><span class="seguranca-info-label"><i class="fas fa-hand-pointer"></i> Touch</span><span class="seguranca-info-val">${l.touchPoints !== undefined ? (l.touchPoints > 0 ? l.touchPoints + ' pontos' : 'Não') : '—'}</span></div>
            <div class="seguranca-info-item"><span class="seguranca-info-label"><i class="fas fa-ethernet"></i> MAC Address</span><span class="seguranca-info-val" style="color:var(--text-muted);font-size:.7rem;">Bloqueado pelo navegador</span></div>
        </div>

        ${l.lat && l.lat !== '—' ? `
        <div style="margin-top:.6rem;display:flex;align-items:center;gap:.5rem;font-size:.74rem;color:var(--text-muted);">
            <i class="fas fa-map-pin" style="color:var(--accent);"></i>
            Coordenadas: ${l.lat}, ${l.lon}
            <a href="https://www.google.com/maps?q=${l.lat},${l.lon}" target="_blank" style="color:var(--accent);"><i class="fas fa-external-link-alt"></i> Ver no mapa</a>
        </div>` : ''}

        <details style="margin-top:.6rem;">
            <summary style="font-size:.72rem;color:var(--text-muted);cursor:pointer;user-select:none;">▶ Ver User Agent completo</summary>
            <div style="margin-top:.4rem;font-size:.68rem;color:var(--text-muted);word-break:break-all;font-family:monospace;background:var(--bg-elevated);padding:.5rem;border-radius:4px;border:1px solid var(--border);">${l.ua || '—'}</div>
        </details>

        ${l.revokedAt ? `<div style="margin-top:.6rem;padding:.4rem .8rem;background:rgba(239,68,68,.1);border:1px solid rgba(239,68,68,.3);border-radius:6px;font-size:.75rem;color:var(--red);"><i class="fas fa-ban"></i> Acesso revogado em ${l.revokedAtStr || '—'}</div>` : ''}
        ${isSuspeito && l.suspeitoNote ? `<div style="margin-top:.6rem;padding:.4rem .8rem;background:rgba(245,158,11,.1);border:1px solid rgba(245,158,11,.3);border-radius:6px;font-size:.75rem;color:var(--amber);"><i class="fas fa-exclamation-triangle"></i> ${l.suspeitoNote}</div>` : ''}
    </div>`;
}

async function appendCeoVpnMonitorSection() {
    const wrapId = 'ceo-vpn-monitor-wrap';
    const host = document.getElementById('seguranca-content');
    if (!host || !isCeoUser()) return;
    document.getElementById(wrapId)?.remove();

    try {
        // Carrega visitor_network e visitor_alerts em paralelo
        const [netSnap, alertsSnap, blockedSnap] = await Promise.all([
            db.collection('visitor_network').orderBy('timestamp', 'desc').limit(80).get(),
            db.collection('visitor_alerts').orderBy('timestamp', 'desc').limit(20).get().catch(() => ({ docs: [] })),
            db.collection('blocked_ips').limit(100).get().catch(() => ({ docs: [] })),
        ]);

        const rows = netSnap.docs.map(d => ({ _docId: d.id, ...d.data() }));
        const alerts = alertsSnap.docs.map(d => ({ _docId: d.id, ...d.data() }));
        const blockedIps = new Set(blockedSnap.docs.map(d => String(d.data().ip || d.id.replace(/_/g, '.'))));

        // Estatísticas
        const total = rows.length;
        const highRisk = rows.filter(r => (Number(r.vpnScore) || 0) >= 60).length;
        const medRisk = rows.filter(r => { const s = Number(r.vpnScore) || 0; return s >= 30 && s < 60; }).length;
        const proxyCount = rows.filter(r => r.proxy).length;
        const hostCount = rows.filter(r => r.hosting).length;
        const uniqueIps = new Set(rows.map(r => r.ip)).size;

        // Top países
        const countryCounts = {};
        rows.forEach(r => { if (r.country) countryCounts[r.country] = (countryCounts[r.country] || 0) + 1; });
        const topCountries = Object.entries(countryCounts).sort((a, b) => b[1] - a[1]).slice(0, 5);

        // ISPs suspeitos mais comuns
        const ispCounts = {};
        rows.filter(r => (Number(r.vpnScore) || 0) >= 30).forEach(r => {
            const isp = String(r.isp || r.org || '').slice(0, 40);
            if (isp) ispCounts[isp] = (ispCounts[isp] || 0) + 1;
        });
        const topSuspectIsps = Object.entries(ispCounts).sort((a, b) => b[1] - a[1]).slice(0, 3);

        function _fmtDt(ts) {
            try { return ts?.toDate ? ts.toDate().toLocaleString('pt-BR') : (ts || '—'); } catch { return '—'; }
        }

        function _riskBadge(score) {
            if (score >= 60) return `<span style="background:rgba(239,68,68,.2);color:#ef4444;padding:.15rem .5rem;border-radius:99px;font-size:.65rem;font-weight:700;">🔴 ALTO ${score}</span>`;
            if (score >= 30) return `<span style="background:rgba(245,158,11,.2);color:#f59e0b;padding:.15rem .5rem;border-radius:99px;font-size:.65rem;font-weight:700;">🟡 MÉD ${score}</span>`;
            return `<span style="background:rgba(34,197,94,.15);color:#22c55e;padding:.15rem .5rem;border-radius:99px;font-size:.65rem;font-weight:700;">🟢 ${score}</span>`;
        }

        function _flagBadges(flags) {
            const map = {
                proxy_detected: { label: 'Proxy', color: '#ef4444' },
                datacenter_hosting: { label: 'Datacenter', color: '#f59e0b' },
                datacenter_asn: { label: 'ASN DC', color: '#f59e0b' },
                datacenter_isp: { label: 'ISP DC', color: '#f59e0b' },
                vpn_isp: { label: 'ISP VPN', color: '#a855f7' },
                vpn_asn: { label: 'ASN VPN', color: '#a855f7' },
                mobile_isp: { label: 'Móvel', color: '#60a5fa' },
                high_risk_country: { label: 'País risco', color: '#ef4444' },
                timezone_mismatch: { label: 'TZ mismatch', color: '#f59e0b' },
                proxy: { label: 'Proxy', color: '#ef4444' },
                hosting: { label: 'Hosting', color: '#f59e0b' },
                mobile_isp: { label: 'Móvel', color: '#60a5fa' },
            };
            return (flags || []).map(f => {
                const m = map[f] || { label: f, color: '#94a3b8' };
                return `<span style="background:${m.color}22;color:${m.color};border:1px solid ${m.color}44;padding:.1rem .4rem;border-radius:6px;font-size:.62rem;font-weight:600;white-space:nowrap;">${escHtml(m.label)}</span>`;
            }).join(' ');
        }

        async function _blockIpFromNetwork(ip) {
            if (!ip || ip === '—') return;
            const key = ip.replace(/\./g, '_').replace(/:/g, '_');
            await db.collection('blocked_ips').doc(key).set({
                ip, reason: 'bloqueio_manual_rede', createdAt: firebase.firestore.FieldValue.serverTimestamp(),
                createdAtStr: new Date().toLocaleString('pt-BR'),
            }, { merge: true });
            showToast(`🚫 IP ${ip} bloqueado!`);
            appendCeoVpnMonitorSection();
        }
        window._vpnBlockIp = _blockIpFromNetwork;

        async function _unblockIp(ip) {
            if (!ip) return;
            const key = ip.replace(/\./g, '_').replace(/:/g, '_');
            await db.collection('blocked_ips').doc(key).delete();
            showToast(`✅ IP ${ip} desbloqueado.`);
            appendCeoVpnMonitorSection();
        }
        window._vpnUnblockIp = _unblockIp;

        async function _clearOldNetwork() {
            if (!confirm('Limpar registros de tráfego de rede? Os bloqueios de IP permanecem.')) return;
            const snap = await db.collection('visitor_network').limit(500).get();
            const batch = db.batch();
            snap.docs.forEach(d => batch.delete(d.ref));
            await batch.commit();
            showToast('Registros de rede limpos.');
            appendCeoVpnMonitorSection();
        }
        window._vpnClearOld = _clearOldNetwork;

        const html = `
        <div id="${wrapId}" class="dashboard-card" style="margin-top:1.5rem;">
            <!-- Cabeçalho -->
            <div style="display:flex;align-items:flex-start;justify-content:space-between;flex-wrap:wrap;gap:.8rem;margin-bottom:1rem;">
                <div>
                    <h3 style="display:flex;align-items:center;gap:.5rem;margin-bottom:.3rem;">
                        <i class="fas fa-shield-virus" style="color:var(--purple);"></i>
                        Tráfego público · Detecção de Rede
                        <span style="font-size:.68rem;background:rgba(168,85,247,.12);color:var(--purple);padding:.15rem .55rem;border-radius:99px;font-weight:600;">Visitantes do site público</span>
                    </h3>
                    <p style="font-size:.76rem;color:var(--text-muted);line-height:1.5;max-width:680px;">
                        Cada visitante do site é analisado por IP via <strong>ip-api + ipapi.co</strong> com detecção de proxy, datacenter, ASN e ISP de VPN.
                        IPs bloqueados ficam em <code style="background:var(--bg-elevated);padding:.1rem .35rem;border-radius:4px;border:1px solid var(--border);">blocked_ips</code> e são barrados em tempo real no próximo acesso.
                    </p>
                </div>
                <div style="display:flex;gap:.5rem;flex-wrap:wrap;">
                    <button onclick="appendCeoVpnMonitorSection()" class="btn-secondary" style="font-size:.75rem;padding:.4rem .8rem;">
                        <i class="fas fa-sync-alt"></i> Atualizar
                    </button>
                    <button onclick="_vpnClearOld()" class="btn-secondary" style="font-size:.75rem;padding:.4rem .8rem;color:var(--red);border-color:rgba(239,68,68,.25);">
                        <i class="fas fa-broom"></i> Limpar registros
                    </button>
                </div>
            </div>

            <!-- KPIs -->
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:.7rem;margin-bottom:1.2rem;">
                ${[
                { label: 'Amostras', val: total, icon: 'fa-eye', color: 'var(--accent)' },
                { label: 'IPs únicos', val: uniqueIps, icon: 'fa-fingerprint', color: 'var(--purple)' },
                { label: 'Risco alto', val: highRisk, icon: 'fa-exclamation-triangle', color: 'var(--red)' },
                { label: 'Risco médio', val: medRisk, icon: 'fa-shield-alt', color: 'var(--amber)' },
                { label: 'Proxy/VPN', val: proxyCount, icon: 'fa-user-secret', color: '#a855f7' },
                { label: 'Datacenter', val: hostCount, icon: 'fa-server', color: 'var(--amber)' },
                { label: 'Bloqueados', val: blockedIps.size, icon: 'fa-ban', color: 'var(--red)' },
            ].map(k => `
                    <div style="background:var(--bg-elevated);border:1px solid var(--border);border-radius:var(--radius);padding:.75rem .9rem;">
                        <div style="font-size:.65rem;color:var(--text-muted);margin-bottom:.25rem;display:flex;align-items:center;gap:.3rem;">
                            <i class="fas ${k.icon}" style="color:${k.color};font-size:.6rem;"></i>${k.label}
                        </div>
                        <div style="font-family:var(--font-display);font-size:1.4rem;font-weight:800;color:${k.val > 0 && k.color !== 'var(--accent)' && k.color !== 'var(--purple)' ? k.color : 'var(--text-primary)'};">${k.val}</div>
                    </div>`).join('')}
            </div>

            <!-- Alertas de alto risco -->
            ${alerts.length > 0 ? `
            <div style="background:rgba(239,68,68,.06);border:1px solid rgba(239,68,68,.2);border-radius:var(--radius);padding:.9rem 1rem;margin-bottom:1rem;">
                <div style="font-size:.72rem;font-weight:700;color:var(--red);text-transform:uppercase;letter-spacing:.06em;margin-bottom:.6rem;">
                    <i class="fas fa-bell"></i> ${alerts.length} alerta${alerts.length > 1 ? 's' : ''} de risco alto
                </div>
                <div style="display:flex;flex-direction:column;gap:.5rem;">
                    ${alerts.slice(0, 5).map(a => {
                const isBlocked = blockedIps.has(String(a.ip));
                return `<div style="display:flex;align-items:center;gap:.6rem;flex-wrap:wrap;font-size:.76rem;">
                            <span style="font-family:monospace;color:var(--text-primary);font-weight:700;">${escHtml(String(a.ip || '—'))}</span>
                            ${_riskBadge(Number(a.vpnScore) || 0)}
                            <span style="color:var(--text-muted);">${escHtml(String(a.vpnSummary || '').slice(0, 60))}</span>
                            <span style="margin-left:auto;display:flex;gap:.35rem;">
                                ${isBlocked
                        ? `<button onclick="_vpnUnblockIp('${escHtml(String(a.ip))}')" style="background:rgba(34,197,94,.1);border:1px solid rgba(34,197,94,.3);color:#22c55e;font-size:.68rem;padding:.2rem .6rem;border-radius:6px;cursor:pointer;font-family:var(--font-ui);">✅ Desbloquear</button>`
                        : `<button onclick="_vpnBlockIp('${escHtml(String(a.ip))}')" style="background:rgba(239,68,68,.1);border:1px solid rgba(239,68,68,.3);color:var(--red);font-size:.68rem;padding:.2rem .6rem;border-radius:6px;cursor:pointer;font-family:var(--font-ui);">🚫 Bloquear IP</button>`
                    }
                            </span>
                        </div>`;
            }).join('')}
                </div>
            </div>` : ''}

            <!-- Top países e ISPs suspeitos -->
            ${(topCountries.length > 0 || topSuspectIsps.length > 0) ? `
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:.8rem;margin-bottom:1rem;">
                ${topCountries.length > 0 ? `
                <div style="background:var(--bg-elevated);border:1px solid var(--border);border-radius:var(--radius);padding:.85rem 1rem;">
                    <div style="font-size:.65rem;font-weight:700;color:var(--text-muted);text-transform:uppercase;letter-spacing:.06em;margin-bottom:.6rem;">🌍 Top países</div>
                    ${topCountries.map(([c, n]) => `
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:.3rem;font-size:.76rem;">
                        <span style="color:var(--text-secondary);">${escHtml(c)}</span>
                        <span style="font-weight:700;color:var(--text-primary);">${n}</span>
                    </div>`).join('')}
                </div>` : '<div></div>'}
                ${topSuspectIsps.length > 0 ? `
                <div style="background:var(--bg-elevated);border:1px solid rgba(239,68,68,.15);border-radius:var(--radius);padding:.85rem 1rem;">
                    <div style="font-size:.65rem;font-weight:700;color:var(--red);text-transform:uppercase;letter-spacing:.06em;margin-bottom:.6rem;">⚠️ ISPs suspeitos frequentes</div>
                    ${topSuspectIsps.map(([isp, n]) => `
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:.3rem;font-size:.74rem;">
                        <span style="color:var(--text-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:160px;">${escHtml(isp)}</span>
                        <span style="font-weight:700;color:var(--amber);">${n}</span>
                    </div>`).join('')}
                </div>` : '<div></div>'}
            </div>` : ''}

            <!-- Tabela principal -->
            ${rows.length === 0
                ? `<div style="color:var(--text-muted);font-size:.82rem;padding:1.5rem;text-align:center;">
                    <i class="fas fa-info-circle" style="margin-right:.4rem;"></i>
                    Nenhum registro ainda — visite o site público para gerar amostras.
                  </div>`
                : `<div style="overflow-x:auto;">
                <table style="width:100%;border-collapse:collapse;font-size:.74rem;">
                    <thead>
                        <tr style="border-bottom:1px solid var(--border);background:var(--bg-elevated);">
                            <th style="padding:.5rem .6rem;text-align:left;color:var(--text-muted);white-space:nowrap;">Quando</th>
                            <th style="padding:.5rem .6rem;text-align:left;color:var(--text-muted);">IP</th>
                            <th style="padding:.5rem .6rem;text-align:left;color:var(--text-muted);">Risco</th>
                            <th style="padding:.5rem .6rem;text-align:left;color:var(--text-muted);">Sinais detectados</th>
                            <th style="padding:.5rem .6rem;text-align:left;color:var(--text-muted);">Localização / ISP</th>
                            <th style="padding:.5rem .6rem;text-align:left;color:var(--text-muted);">Dispositivo</th>
                            <th style="padding:.5rem .6rem;text-align:left;color:var(--text-muted);">Ação</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${rows.map(r => {
                    const score = Number(r.vpnScore) || 0;
                    const isBlocked = blockedIps.has(String(r.ip));
                    const rowBg = score >= 60
                        ? 'rgba(239,68,68,.06)'
                        : score >= 30
                            ? 'rgba(245,158,11,.04)'
                            : 'transparent';
                    const loc = [r.city, r.country].filter(Boolean).join(', ') || '—';
                    const isp = String(r.isp || r.org || '—').slice(0, 35);
                    const device = r.deviceIcon || (r.deviceType || '💻');
                    return `<tr style="border-bottom:1px solid rgba(255,255,255,.03);background:${rowBg};">
                                <td style="padding:.45rem .6rem;white-space:nowrap;color:var(--text-muted);">${_fmtDt(r.timestamp)}</td>
                                <td style="padding:.45rem .6rem;">
                                    <span style="font-family:monospace;color:var(--text-primary);font-weight:600;">${escHtml(String(r.ip || '—'))}</span>
                                    ${isBlocked ? '<span style="background:rgba(239,68,68,.15);color:var(--red);font-size:.6rem;padding:.1rem .35rem;border-radius:4px;margin-left:.3rem;font-weight:700;">BLOQ</span>' : ''}
                                    ${r.lat && r.lon && r.lat !== 0 ? `<br><a href="https://www.google.com/maps?q=${r.lat},${r.lon}" target="_blank" style="font-size:.6rem;color:var(--accent);">📍 Ver no mapa</a>` : ''}
                                </td>
                                <td style="padding:.45rem .6rem;">${_riskBadge(score)}</td>
                                <td style="padding:.45rem .6rem;">${_flagBadges(r.flags) || '<span style="color:var(--text-muted);font-size:.7rem;">—</span>'}</td>
                                <td style="padding:.45rem .6rem;font-size:.72rem;">
                                    <div style="color:var(--text-secondary);">${escHtml(loc)}</div>
                                    <div style="color:var(--text-muted);font-size:.68rem;">${escHtml(isp)}</div>
                                    ${r.timezone ? `<div style="color:var(--text-muted);font-size:.63rem;">⏰ ${escHtml(r.timezone)}</div>` : ''}
                                </td>
                                <td style="padding:.45rem .6rem;font-size:.7rem;color:var(--text-muted);">
                                    ${escHtml(device)}
                                    ${r.browser ? `<br>${escHtml(r.browser)}` : ''}
                                </td>
                                <td style="padding:.45rem .6rem;">
                                    ${isBlocked
                            ? `<button onclick="_vpnUnblockIp('${escHtml(String(r.ip))}')"
                                            style="background:rgba(34,197,94,.1);border:1px solid rgba(34,197,94,.25);color:#22c55e;font-size:.65rem;padding:.2rem .55rem;border-radius:6px;cursor:pointer;white-space:nowrap;font-family:var(--font-ui);">
                                            ✅ Desbloquear
                                           </button>`
                            : `<button onclick="_vpnBlockIp('${escHtml(String(r.ip))}')"
                                            style="background:rgba(239,68,68,.08);border:1px solid rgba(239,68,68,.2);color:var(--red);font-size:.65rem;padding:.2rem .55rem;border-radius:6px;cursor:pointer;white-space:nowrap;font-family:var(--font-ui);">
                                            🚫 Bloquear
                                           </button>`
                        }
                                </td>
                            </tr>`;
                }).join('')}
                    </tbody>
                </table>
                </div>`
            }
        </div>`;

        host.insertAdjacentHTML('beforeend', html);
    } catch (e) {
        console.warn('appendCeoVpnMonitorSection', e);
        const host2 = document.getElementById('seguranca-content');
        if (host2) host2.insertAdjacentHTML('beforeend', `<div class="dashboard-card" style="margin-top:1rem;color:var(--text-muted);font-size:.82rem;"><i class="fas fa-exclamation-triangle" style="color:var(--amber);margin-right:.4rem;"></i>Erro ao carregar detecção de rede: ${e.message}</div>`);
    }
}

async function marcarSuspeito(docId, statusAtual) {
    if (!db) return;
    try {
        const novoStatus = statusAtual === 'suspeito' ? 'encerrado' : 'suspeito';
        const ref = db.collection('login_historico').doc(docId);
        const prev = await ref.get();
        const pdata = prev.exists ? prev.data() : {};
        const ip = pdata.ip;

        await ref.update({
            status: novoStatus,
            suspeitoNote: novoStatus === 'suspeito' ? 'Marcado manualmente pelo admin em ' + new Date().toLocaleString('pt-BR') : null,
        });

        if (novoStatus === 'suspeito') {
            if (ip && ip !== '—') {
                const key = String(ip).replace(/\./g, '_').replace(/:/g, '_');
                await db.collection('blocked_ips').doc(key).set({
                    ip: ip,
                    reason: 'marcado_suspeito',
                    loginHistoricoId: docId,
                    createdAt: firebase.firestore.FieldValue.serverTimestamp(),
                    createdAtStr: new Date().toLocaleString('pt-BR'),
                }, { merge: true });
                showToast('⚠️ Suspeito — IP ' + ip + ' bloqueado no site público.', 'warning');
            } else {
                showToast('⚠️ Marcado como suspeito (IP não registrado — não foi possível bloquear por IP).', 'warning');
            }
        } else {
            showToast('✅ Marcação removida (bloqueio por IP permanece — remova manualmente em Firestore se precisar).');
        }
        loadSeguranca();
    } catch (e) { showToast('Erro ao atualizar', 'error'); }
}

async function revogarAcesso(docId) {
    if (!db) return;
    deleteId = docId;
    const modal = document.getElementById('delete-modal');
    const p = document.querySelector('#delete-modal .modal-confirm p');
    const h3 = document.querySelector('#delete-modal .modal-confirm h3');
    const btn = document.getElementById('confirm-delete-fn');
    if (h3) h3.textContent = 'Revogar Acesso';
    if (p) p.textContent = 'Isso marcará esta sessão como removida/revogada no histórico.';
    if (btn) btn.dataset.mode = 'revogar';
    if (modal) modal.classList.add('active');
}

async function confirmarRevogacao(docId) {
    if (!db) return;
    try {
        await db.collection('login_historico').doc(docId).update({
            status: 'removido',
            revokedAt: firebase.firestore.FieldValue.serverTimestamp(),
            revokedAtStr: new Date().toLocaleString('pt-BR'),
        });
        await db.collection('config').doc('security').set({
            blockedSessions: firebase.firestore.FieldValue.arrayUnion(docId),
            updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        }, { merge: true });
        showToast('🚫 Acesso revogado!');
        loadSeguranca();
    } catch (e) { showToast('Erro ao revogar', 'error'); }
}

async function encerrarTodasSessoes() {
    if (!db || !currentUser) return;
    const sessionStart = localStorage.getItem(SESSION_KEY);
    const currentId = currentUser.uid + '_' + sessionStart;
    try {
        const snap = await db.collection('login_historico').where('status', '==', 'ativo').get();
        const batch = db.batch();
        let count = 0;
        snap.docs.forEach(d => {
            if (d.id !== currentId) {
                batch.update(d.ref, { status: 'encerrado', logoutAtStr: new Date().toLocaleString('pt-BR'), forcedLogout: true });
                count++;
            }
        });
        if (count > 0) { await batch.commit(); showToast('✅ ' + count + ' sessão(ões) encerrada(s)!'); }
        else showToast('Nenhuma outra sessão ativa.');
        loadSeguranca();
    } catch (e) { showToast('Erro ao encerrar sessões', 'error'); }
}

async function limparHistoricoAntigo() {
    if (!db) return;
    if (!confirm('Remove todo o histórico de logins no Firestore, exceto a sessão atual neste navegador. Continuar?')) return;
    try {
        const snap = await db.collection('login_historico').get();
        const sessionStart = localStorage.getItem(SESSION_KEY);
        const currentLoginId = currentUser && sessionStart ? currentUser.uid + '_' + sessionStart : null;
        const toDelete = snap.docs.filter(d => d.id !== currentLoginId);
        if (!toDelete.length) {
            showToast('Nenhum registro para remover além da sessão atual.');
            loadSeguranca();
            return;
        }
        const CHUNK = 400;
        for (let i = 0; i < toDelete.length; i += CHUNK) {
            const batch = db.batch();
            toDelete.slice(i, i + CHUNK).forEach(d => batch.delete(d.ref));
            await batch.commit();
        }
        showToast('🗑️ ' + toDelete.length + ' registro(s) removido(s).');
        loadSeguranca();
    } catch (e) {
        console.error('limparHistoricoAntigo', e);
        showToast('Erro ao limpar histórico', 'error');
    }
}


// ========== CONFIGURAÇÕES ==========
function loadConfiguracoes() {
    if (currentUser) {
        setEl('settings-email', currentUser.email || '—');
        setEl('settings-uid', currentUser.uid || '—');
        const sessionStart = localStorage.getItem(SESSION_KEY);
        const loginDisplay = sessionStart ? new Date(parseInt(sessionStart)).toLocaleString('pt-BR') : '—';
        const expDisplay = sessionStart ? new Date(parseInt(sessionStart) + SESSION_DURATION_MS).toLocaleString('pt-BR') : '—';
        setEl('settings-login-time', loginDisplay);
        setEl('settings-session-expires', expDisplay);
    }
    setEl('settings-date', new Date().toLocaleDateString('pt-BR', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }));
}

function exportarDados() {
    if (!imoveisData.length) { showToast('Nenhum dado', 'error'); return; }
    const blob = new Blob([JSON.stringify(imoveisData, null, 2)], { type: 'application/json' });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `leandro-imoveis-${new Date().toISOString().slice(0, 10)}.json` });
    a.click(); showToast('Exportado!');
}

// ========== CRUD MODULAR, GESTÃO DE MÍDIAS & LIVE PREVIEW ==========
let _editorPhotos = [];
let _editorSelos = [];
let _editorFeatures = [];
window._lbFormDirty = false;

function markFormDirty() {
    window._lbFormDirty = true;
    const ind = document.getElementById('dirty-indicator');
    if (ind) ind.style.display = 'inline-flex';
}

function clearFormDirty() {
    window._lbFormDirty = false;
    const ind = document.getElementById('dirty-indicator');
    if (ind) ind.style.display = 'none';
}

function cancelImovelEdit() {
    if (window._lbFormDirty) {
        if (!confirm('Descartar as alterações não salvas e voltar para a listagem?')) return;
    }
    clearFormDirty();
    resetForm();
    showSection('imoveis');
}

function _syncTipoUI(tipo) {
    const isTerreno = tipo === 'Terreno';
    const terrenoFields = document.getElementById('terreno-fields');
    const resFields = document.getElementById('imovel-specs-residencial');
    const precoTipoWrap = document.getElementById('preco-tipo-wrap');
    if (terrenoFields) terrenoFields.style.display = isTerreno ? '' : 'none';
    if (resFields) resFields.style.display = isTerreno ? 'none' : '';
    if (precoTipoWrap) precoTipoWrap.style.display = isTerreno ? '' : 'none';
}

function _syncPrecoUI(mode) {
    const precoNormalWrap = document.getElementById('preco-normal-wrap');
    const precoLivreWrap = document.getElementById('preco-livre-wrap');
    const lancWrap = document.getElementById('lancamento-fields');
    if (precoNormalWrap) precoNormalWrap.style.display = mode === 'normal' ? '' : 'none';
    if (precoLivreWrap) precoLivreWrap.style.display = mode === 'livre' ? '' : 'none';
    if (lancWrap) lancWrap.style.display = mode === 'lancamento' ? '' : 'none';
}

function _updateAnuncioPreview() {
    const dias = parseInt(document.getElementById('imovel-anuncio-duracao')?.value || 0, 10);
    const preview = document.getElementById('anuncio-expiracao-preview');
    if (!preview) return;
    if (dias === 0) {
        preview.textContent = 'Sem prazo definido — permanente';
    } else {
        const expira = new Date(Date.now() + dias * 86400000);
        preview.textContent = `Expira em: ${expira.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })}`;
    }
}

// ── Selos / Badges customizáveis ──
function renderSelosUI() {
    const list = document.getElementById('selos-selected-list');
    if (list) {
        list.innerHTML = _editorSelos.map((s, idx) => `
            <span class="chip-selected-pill chip-selected-pill--badge">
                ${escHtml(s)}
                <button type="button" onclick="removeSelo(${idx})" aria-label="Remover selo">&times;</button>
            </span>
        `).join('');
    }
    document.querySelectorAll('#selos-suggestions .chip-sug-btn').forEach(btn => {
        const val = btn.dataset.selo || '';
        btn.classList.toggle('active', _editorSelos.some(s => s.toLowerCase() === val.toLowerCase()));
    });
    renderLivePreview();
}

function toggleSeloSuggestion(val) {
    const clean = String(val || '').trim();
    if (!clean) return;
    const idx = _editorSelos.findIndex(s => s.toLowerCase() === clean.toLowerCase());
    if (idx >= 0) _editorSelos.splice(idx, 1);
    else _editorSelos.push(clean);
    markFormDirty();
    renderSelosUI();
}

function addCustomSelo() {
    const inp = document.getElementById('imovel-selo-custom');
    const val = (inp?.value || '').trim();
    if (!val) return;
    if (!_editorSelos.some(s => s.toLowerCase() === val.toLowerCase())) {
        _editorSelos.push(val);
        markFormDirty();
    }
    if (inp) inp.value = '';
    renderSelosUI();
}

function removeSelo(idx) {
    _editorSelos.splice(idx, 1);
    markFormDirty();
    renderSelosUI();
}

// ── Diferenciais / Tags customizáveis ──
function renderFeaturesUI() {
    const list = document.getElementById('diferenciais-selected-list');
    if (list) {
        list.innerHTML = _editorFeatures.map((f, idx) => `
            <span class="chip-selected-pill">
                <i class="fas fa-check" style="font-size:.62rem;"></i> ${escHtml(f)}
                <button type="button" onclick="removeFeature(${idx})" aria-label="Remover diferencial">&times;</button>
            </span>
        `).join('');
    }
    document.querySelectorAll('#diferenciais-suggestions .chip-sug-btn').forEach(btn => {
        const val = btn.dataset.feat || '';
        btn.classList.toggle('active', _editorFeatures.some(f => f.toLowerCase() === val.toLowerCase()));
    });
    renderLivePreview();
}

function toggleFeatureSuggestion(val) {
    const clean = String(val || '').trim();
    if (!clean) return;
    const idx = _editorFeatures.findIndex(f => f.toLowerCase() === clean.toLowerCase());
    if (idx >= 0) _editorFeatures.splice(idx, 1);
    else _editorFeatures.push(clean);
    markFormDirty();
    renderFeaturesUI();
}

function addCustomFeature() {
    const inp = document.getElementById('imovel-feat-custom');
    const val = (inp?.value || '').trim();
    if (!val) return;
    if (!_editorFeatures.some(f => f.toLowerCase() === val.toLowerCase())) {
        _editorFeatures.push(val);
        markFormDirty();
    }
    if (inp) inp.value = '';
    renderFeaturesUI();
}

function removeFeature(idx) {
    _editorFeatures.splice(idx, 1);
    markFormDirty();
    renderFeaturesUI();
}

// ── Gestão Visual de Fotos (capa em 1 clique + reordenação) ──
function syncHiddenCoverInput() {
    const hidden = document.getElementById('imovel-imagem');
    if (hidden) hidden.value = _editorPhotos[0] || '';
}

function renderMediaPhotosList() {
    const container = document.getElementById('media-photos-list');
    syncHiddenCoverInput();
    if (!container) return;
    if (!_editorPhotos.length) {
        container.innerHTML = `<div class="media-photo-empty">
            <i class="fas fa-images" style="font-size:1.3rem;margin-bottom:.35rem;display:block;opacity:.55;"></i>
            Nenhuma foto adicionada ainda. Cole uma ou mais URLs acima (ou salve sem fotos — o site exibirá um placeholder elegante).
        </div>`;
        renderLivePreview();
        return;
    }
    const fb = _adminFallbackThumb('Prévia');
    container.innerHTML = _editorPhotos.map((url, idx) => `
        <div class="media-photo-item ${idx === 0 ? 'is-cover' : ''}">
            <div class="media-photo-thumb">
                <img src="${escHtml(url || fb)}" alt="Foto ${idx + 1}" referrerpolicy="no-referrer" onerror="if(window.LBHelpers) window.LBHelpers.applyImageFallback(this,'property','Foto ${idx + 1}')">
                ${idx === 0 ? '<span class="media-cover-tag">★ CAPA</span>' : ''}
            </div>
            <div class="media-photo-controls">
                <button type="button" class="media-ctrl-btn" onclick="setCoverPhoto(${idx})" title="Definir como capa principal" ${idx === 0 ? 'disabled' : ''}>
                    <i class="fas fa-star"></i> Capa
                </button>
                <div style="display:flex;gap:.2rem;">
                    <button type="button" class="media-ctrl-btn" onclick="movePhoto(${idx},-1)" title="Mover para esquerda" ${idx === 0 ? 'disabled' : ''}><i class="fas fa-arrow-left"></i></button>
                    <button type="button" class="media-ctrl-btn" onclick="movePhoto(${idx},1)" title="Mover para direita" ${idx === _editorPhotos.length - 1 ? 'disabled' : ''}><i class="fas fa-arrow-right"></i></button>
                    <button type="button" class="media-ctrl-btn btn-del" onclick="removePhotoAt(${idx})" title="Remover foto"><i class="fas fa-trash"></i></button>
                </div>
            </div>
        </div>
    `).join('');
    renderLivePreview();
}

function addPhotosFromInput() {
    const ta = document.getElementById('new-photo-url');
    const raw = (ta?.value || '').trim();
    if (!raw) { showToast('Cole pelo menos uma URL de foto', 'warning'); return; }
    const urls = raw.split(/[\n\r,]+/).map(u => u.trim()).filter(Boolean);
    let added = 0;
    urls.forEach(u => {
        if (!/^https?:\/\//i.test(u)) return;
        if (!_editorPhotos.includes(u)) {
            _editorPhotos.push(u);
            added++;
        }
    });
    if (!added) {
        showToast('Nenhuma URL válida (http:// ou https://) encontrada.', 'warning');
        return;
    }
    if (ta) ta.value = '';
    markFormDirty();
    renderMediaPhotosList();
    showToast(`${added} ${added === 1 ? 'foto adicionada' : 'fotos adicionadas'}!`);
}

function setCoverPhoto(idx) {
    if (idx <= 0 || idx >= _editorPhotos.length) return;
    const [picked] = _editorPhotos.splice(idx, 1);
    _editorPhotos.unshift(picked);
    markFormDirty();
    renderMediaPhotosList();
    showToast('Foto de capa atualizada!');
}

function movePhoto(idx, delta) {
    const next = idx + delta;
    if (next < 0 || next >= _editorPhotos.length) return;
    const tmp = _editorPhotos[idx];
    _editorPhotos[idx] = _editorPhotos[next];
    _editorPhotos[next] = tmp;
    markFormDirty();
    renderMediaPhotosList();
}

function removePhotoAt(idx) {
    _editorPhotos.splice(idx, 1);
    markFormDirty();
    renderMediaPhotosList();
}

// ── Validação Inteligente de Vídeos no ADM ──
function validateVideoRow(rowEl) {
    const inp = rowEl.querySelector('.video-input');
    const msgEl = rowEl.querySelector('.video-validation-msg');
    if (!inp || !msgEl) return;
    const val = (inp.value || '').trim();
    if (!val) {
        msgEl.className = 'video-validation-msg';
        msgEl.innerHTML = '';
        return;
    }
    const parsed = window.LBHelpers ? window.LBHelpers.parseVideoUrl(val) : null;
    if (parsed && parsed.valid) {
        msgEl.className = 'video-validation-msg ok';
        const hint = parsed.provider === 'youtube' ? 'YouTube válido — embed automático pronto' : `${parsed.label} válido e suportado`;
        msgEl.innerHTML = `<i class="fas fa-check-circle"></i> ${escHtml(hint)}`;
    } else {
        msgEl.className = 'video-validation-msg err';
        msgEl.innerHTML = `<i class="fas fa-exclamation-triangle"></i> Link não reconhecido. Use YouTube (watch, shorts, youtu.be), Vimeo ou arquivo direto .mp4/.webm (este link será ocultado no site público).`;
    }
}

function clearVideos() {
    const container = document.getElementById('videos-inputs-container');
    if (!container) return;
    container.innerHTML = '';
    addVideoInput('', { silent: true });
}

function addVideoInput(initialVal = '', opts = {}) {
    const container = document.getElementById('videos-inputs-container');
    if (!container) return;
    const row = document.createElement('div');
    row.className = 'video-row-item';
    row.innerHTML = `
        <div class="video-row-top">
            <input type="url" class="video-input" placeholder="Cole link do YouTube (watch, shorts, youtu.be), Vimeo ou .mp4/.webm" value="${escHtml(initialVal || '')}">
            <button type="button" class="media-ctrl-btn btn-del" title="Remover vídeo" onclick="removeVideoRow(this)"><i class="fas fa-times"></i></button>
        </div>
        <div class="video-validation-msg"></div>
    `;
    const inp = row.querySelector('.video-input');
    inp.addEventListener('input', () => {
        markFormDirty();
        validateVideoRow(row);
        renderLivePreview();
    });
    container.appendChild(row);
    validateVideoRow(row);
    if (!opts.silent) inp.focus();
}

function removeVideoRow(btn) {
    const container = document.getElementById('videos-inputs-container');
    const row = btn.closest('.video-row-item');
    if (row) row.remove();
    if (container && !container.children.length) addVideoInput('', { silent: true });
    markFormDirty();
    renderLivePreview();
}

// ── Live Preview do Card em Tempo Real ──
function _collectFormSnapshot() {
    const getVal = id => (document.getElementById(id)?.value || '').trim();
    const getNum = id => parseFloat(document.getElementById(id)?.value || 0) || 0;
    const tipo = getVal('imovel-tipo') || 'Apartamento';
    const isTerreno = tipo === 'Terreno';
    const precoModo = getVal('imovel-preco-modo') || 'normal';
    const precoRaw = precoModo === 'normal'
        ? parseFloat(getVal('imovel-preco').replace(/[^0-9]/g, '')) || 0
        : (precoModo === 'livre' ? (parseFloat(getVal('imovel-preco-ref').replace(/[^0-9]/g, '')) || 0) : 0);

    const rawVideos = Array.from(document.querySelectorAll('#videos-inputs-container .video-input'))
        .map(i => i.value.trim())
        .filter(Boolean);

    return {
        titulo: getVal('imovel-titulo'),
        legenda: getVal('imovel-legenda'),
        descricao: getVal('imovel-descricao'),
        bairro: getVal('imovel-bairro'),
        localidade: getVal('imovel-localidade') || null,
        tipo,
        status: getVal('imovel-status') || 'disponivel',
        destaque: !!document.getElementById('imovel-destaque-check')?.checked,
        selos: [..._editorSelos],
        diferenciais: [..._editorFeatures],
        previsaoEntrega: getVal('imovel-previsao-entrega') || null,
        ctaTexto: getVal('imovel-cta-texto') || null,
        area: parseInt(getVal('imovel-area'), 10) || 0,
        areaPrivativa: getVal('imovel-area-privativa') ? parseFloat(getVal('imovel-area-privativa')) : null,
        precoModo,
        preco: precoRaw,
        precoTexto: precoModo === 'livre' ? getVal('imovel-preco-texto') : null,
        precoTipo: isTerreno ? (getVal('imovel-preco-tipo') || 'total') : 'total',
        lancamento: precoModo === 'lancamento' ? {
            aPartirDe: parseFloat(getVal('imovel-lanc-apartir').replace(/[^0-9]/g, '')) || null,
            entrada: parseFloat(getVal('imovel-lanc-entrada').replace(/[^0-9]/g, '')) || null,
            parcelas: getVal('imovel-lanc-parcelas') || null,
        } : null,
        quartos: isTerreno ? 0 : (parseInt(getVal('imovel-quartos'), 10) || 0),
        suites: isTerreno ? 0 : (parseInt(getVal('imovel-suites'), 10) || 0),
        banheiros: isTerreno ? 0 : (parseInt(getVal('imovel-banheiros'), 10) || 0),
        vagas: isTerreno ? 0 : getNum('imovel-vagas'),
        condominio: isTerreno ? 0 : getNum('imovel-condominio'),
        iptu: isTerreno ? getNum('imovel-iptu-terreno') : getNum('imovel-iptu'),
        andar: !isTerreno && getVal('imovel-andar') ? parseInt(getVal('imovel-andar'), 10) : null,
        totalAndares: !isTerreno && getVal('imovel-total-andares') ? parseInt(getVal('imovel-total-andares'), 10) : null,
        sol: !isTerreno ? (getVal('imovel-sol') || null) : null,
        posicao: !isTerreno ? (getVal('imovel-posicao') || null) : null,
        mobiliado: !isTerreno ? (getVal('imovel-mobiliado') || null) : null,
        frente: isTerreno ? (parseFloat(getVal('imovel-frente')) || null) : null,
        zoneamento: isTerreno ? (getVal('imovel-zoneamento') || null) : null,
        topografia: isTerreno ? (getVal('imovel-topografia') || null) : null,
        imagem: _editorPhotos[0] || '',
        fotos: [..._editorPhotos],
        videos: rawVideos,
        video: rawVideos[0] || null,
        anuncioAtivo: getVal('imovel-anuncio-ativo') === 'true',
        anuncioDuracao: parseInt(getVal('imovel-anuncio-duracao'), 10) || 0,
    };
}

function renderLivePreview() {
    const el = document.getElementById('imovel-live-preview');
    const imo = _collectFormSnapshot();

    // Atualiza Score de Qualidade ao vivo no Editor
    const qBox = document.getElementById('editor-quality-box');
    if (qBox) {
        const q = computePropertyQuality(imo);
        const col = _qualityColor(q.score);
        qBox.innerHTML = `
            <div class="eq-head">
                <span>Qualidade do anúncio</span>
                <span style="color:${col};">${q.score}%</span>
            </div>
            <div class="eq-track"><div class="eq-fill" style="width:${q.score}%;background:${col};"></div></div>
            <div class="eq-missing">${q.missing.length ? 'Dica para melhorar: ' + escHtml(q.missing.slice(0, 3).join(' · ')) : '<span style="color:var(--green);">Anúncio pronto para alta conversão!</span>'}</div>
        `;
    }

    if (!el) return;
    const priceInfo = window.LBHelpers ? window.LBHelpers.formatPropertyPrice(imo) : { display: 'Sob consulta' };
    const badges = window.LBHelpers ? window.LBHelpers.getPropertyBadges(imo) : [];
    const ctaText = window.LBHelpers ? window.LBHelpers.getPropertyWhatsAppCTA(imo) : 'Consultar valor e agendar visita';
    const validVideos = window.LBHelpers ? window.LBHelpers.getValidVideos(imo) : [];
    const totalMedia = Math.max(1, imo.fotos.length + validVideos.length);
    const cover = imo.imagem || _adminFallbackThumb(imo.bairro || 'Prévia do Imóvel');
    const summary = imo.legenda || imo.descricao || 'Adicione uma legenda curta ou descrição para destacar os diferenciais deste imóvel.';

    const tags = [];
    if (imo.area) tags.push(`${imo.area} m²`);
    if (imo.quartos) tags.push(`${imo.quartos} qts`);
    if (imo.suites) tags.push(`${imo.suites} suítes`);
    if (imo.vagas) tags.push(`${imo.vagas} vagas`);
    if (imo.tipo) tags.push(imo.tipo);

    el.innerHTML = `
        <div class="lp-img-wrap">
            <img src="${escHtml(cover)}" alt="Prévia" referrerpolicy="no-referrer" onerror="if(window.LBHelpers) window.LBHelpers.applyImageFallback(this,'property','Prévia')">
            ${imo.bairro ? `<span class="lp-bairro-badge">${escHtml(imo.bairro)}</span>` : ''}
            ${imo.destaque ? '<span class="lp-dest-badge">★ Destaque</span>' : ''}
            <span class="lp-media-count"><i class="fas ${validVideos.length ? 'fa-photo-video' : 'fa-images'}"></i> ${totalMedia} ${totalMedia === 1 ? 'mídia' : 'mídias'}</span>
        </div>
        <div class="lp-body">
            ${badges.length ? `<div class="lp-selos">${badges.slice(0, 3).map(b => `<span class="lp-selo">${escHtml(b)}</span>`).join('')}</div>` : ''}
            <div class="lp-title">${escHtml(imo.titulo || 'Título do imóvel aparecerá aqui')}</div>
            ${tags.length ? `<div class="lp-tags">${tags.map(t => `<span class="lp-tag">${escHtml(t)}</span>`).join('')}</div>` : ''}
            <div class="lp-price">${escHtml(priceInfo.display)}</div>
            <div class="lp-desc">${escHtml(summary)}</div>
            <div class="lp-cta-preview"><i class="fab fa-whatsapp"></i> ${escHtml(ctaText)}</div>
        </div>
    `;
}

function applyImoveisFilter() {
    const t = (document.getElementById('search-imoveis')?.value || '').toLowerCase().trim();
    const b = document.getElementById('filter-bairro')?.value || '';
    const s = document.getElementById('filter-status')?.value || '';
    let filtered = imoveisData;

    if (_imoveisQuickFilter === 'destaque') {
        filtered = filtered.filter(i => i.destaque === true);
    } else if (_imoveisQuickFilter) {
        filtered = filtered.filter(i => (i.status || 'disponivel') === _imoveisQuickFilter);
    }

    if (t) {
        filtered = filtered.filter(i => {
            const hay = [
                i.titulo, i.legenda, i.bairro, i.descricao, i.tipo,
                ...(Array.isArray(i.selos) ? i.selos : []),
                ...(Array.isArray(i.diferenciais) ? i.diferenciais : []),
            ].join(' ').toLowerCase();
            return hay.includes(t);
        });
    }
    if (b) filtered = filtered.filter(i => i.bairro === b);
    if (s) filtered = filtered.filter(i => (i.status || 'disponivel') === s);
    renderImoveisTable(filtered);
}

function setupFormListeners() {
    document.getElementById('search-imoveis')?.addEventListener('input', applyImoveisFilter);
    document.getElementById('filter-bairro')?.addEventListener('change', applyImoveisFilter);
    document.getElementById('filter-status')?.addEventListener('change', () => {
        _imoveisQuickFilter = '';
        document.querySelectorAll('#imoveis-quick-pills .qpill').forEach(btn => {
            btn.classList.toggle('active', (btn.dataset.qfilter || '') === '');
        });
        applyImoveisFilter();
    });

    // Formatação automática de moeda BRL nos campos numéricos de preço
    ['imovel-preco', 'imovel-preco-ref', 'imovel-lanc-apartir', 'imovel-lanc-entrada'].forEach(id => {
        document.getElementById(id)?.addEventListener('input', e => {
            const digits = e.target.value.replace(/[^0-9]/g, '');
            e.target.value = digits ? parseInt(digits, 10).toLocaleString('pt-BR') : '';
        });
    });

    document.getElementById('imovel-preco-modo')?.addEventListener('change', e => {
        _syncPrecoUI(e.target.value);
        renderLivePreview();
    });

    document.getElementById('imovel-tipo')?.addEventListener('change', e => {
        _syncTipoUI(e.target.value);
        renderLivePreview();
    });

    document.getElementById('imovel-anuncio-ativo')?.addEventListener('change', e => {
        const wrap = document.getElementById('anuncio-duracao-wrap');
        if (wrap) wrap.style.display = e.target.value === 'true' ? '' : 'none';
        if (e.target.value === 'true') _updateAnuncioPreview();
    });
    document.getElementById('imovel-anuncio-duracao')?.addEventListener('change', _updateAnuncioPreview);

    // Sugestões de selos e diferenciais
    document.querySelectorAll('#selos-suggestions .chip-sug-btn').forEach(btn => {
        btn.addEventListener('click', () => toggleSeloSuggestion(btn.dataset.selo));
    });
    document.getElementById('imovel-selo-custom')?.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); addCustomSelo(); }
    });

    document.querySelectorAll('#diferenciais-suggestions .chip-sug-btn').forEach(btn => {
        btn.addEventListener('click', () => toggleFeatureSuggestion(btn.dataset.feat));
    });
    document.getElementById('imovel-feat-custom')?.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); addCustomFeature(); }
    });

    // Live Preview + Dirty state em qualquer alteração do formulário
    const form = document.getElementById('imovel-form');
    if (form) {
        form.addEventListener('input', () => { markFormDirty(); renderLivePreview(); });
        form.addEventListener('change', () => { markFormDirty(); renderLivePreview(); });
    }

    // Aviso antes de fechar aba com alterações não salvas
    window.addEventListener('beforeunload', (e) => {
        if (window._lbFormDirty && document.querySelector('.admin-section.active')?.id === 'section-adicionar') {
            e.preventDefault();
            e.returnValue = '';
        }
    });

    form?.addEventListener('submit', async e => {
        e.preventDefault();
        const id = (document.getElementById('imovel-id')?.value || '').trim();
        const snap = _collectFormSnapshot();

        if (!snap.titulo) {
            showToast('Informe pelo menos o título principal do imóvel.', 'error');
            document.getElementById('imovel-titulo')?.focus();
            return;
        }
        if (!snap.bairro) {
            showToast('Informe o bairro do imóvel.', 'error');
            document.getElementById('imovel-bairro')?.focus();
            return;
        }

        // Normaliza vídeos válidos (YouTube watch/shorts/youtu.be -> embed ou URL limpa suportada)
        const normalizedVideos = [];
        const invalidVideos = [];
        snap.videos.forEach(v => {
            const parsed = window.LBHelpers ? window.LBHelpers.parseVideoUrl(v) : null;
            if (parsed && parsed.valid) {
                normalizedVideos.push(parsed.provider === 'youtube' ? `https://www.youtube.com/watch?v=${parsed.id}` : parsed.originalUrl);
            } else {
                invalidVideos.push(v);
            }
        });
        if (invalidVideos.length) {
            showToast(`${invalidVideos.length} link(s) de vídeo não reconhecido(s) foram ignorados para evitar erro no site.`, 'warning');
        }

        const data = {
            ...snap,
            videos: normalizedVideos,
            video: normalizedVideos[0] || null,
            anuncioExpiraEm: (snap.anuncioAtivo && snap.anuncioDuracao > 0)
                ? new Date(Date.now() + snap.anuncioDuracao * 86400000).toISOString()
                : null,
            updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        };

        const btn = document.getElementById('btn-save-imovel') || document.querySelector('#imovel-form .btn-primary');
        if (btn) { btn.innerHTML = '<span class="loading"></span> Salvando...'; btn.disabled = true; }

        try {
            if (id) {
                await db.collection('imoveis').doc(id).update(data);
                showToast('Imóvel atualizado com sucesso!');
            } else {
                data.createdAt = firebase.firestore.FieldValue.serverTimestamp();
                await db.collection('imoveis').add(data);
                showToast('Imóvel publicado com sucesso!');
            }
            clearFormDirty();
            resetForm();
            showSection('imoveis');
        } catch (err) {
            showToast('Erro ao salvar — ' + err.message, 'error');
        } finally {
            if (btn) {
                btn.innerHTML = '<i class="fas fa-save"></i><span id="btn-submit-text">Salvar Imóvel</span>';
                btn.disabled = false;
            }
        }
    });

    // Atalho Ctrl+S / Cmd+S no Editor de Imóveis + Quick Edit form
    document.getElementById('qe-preco')?.addEventListener('input', e => {
        const digits = e.target.value.replace(/[^0-9]/g, '');
        e.target.value = digits ? parseInt(digits, 10).toLocaleString('pt-BR') : '';
    });

    document.getElementById('quick-edit-form')?.addEventListener('submit', async e => {
        e.preventDefault();
        const id = document.getElementById('qe-id')?.value;
        if (!id || !db) return;
        const mode = document.getElementById('qe-preco-modo')?.value || 'normal';
        const status = document.getElementById('qe-status')?.value || 'disponivel';
        const destaque = !!document.getElementById('qe-destaque')?.checked;
        const precoNum = mode === 'normal'
            ? (parseFloat((document.getElementById('qe-preco')?.value || '').replace(/[^0-9]/g, '')) || 0)
            : 0;
        const precoTexto = mode === 'livre' ? (document.getElementById('qe-preco-texto')?.value || '').trim() : null;

        const btn = document.getElementById('qe-save-btn');
        if (btn) { btn.disabled = true; btn.innerHTML = '<span class="loading"></span>'; }
        try {
            await db.collection('imoveis').doc(id).update({
                status,
                destaque,
                precoModo: mode,
                preco: precoNum,
                precoTexto,
                updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
            });
            showToast('Alterações salvas!');
            closeQuickEdit();
        } catch (err) {
            showToast('Erro ao atualizar: ' + err.message, 'error');
        } finally {
            if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-save"></i> Salvar'; }
        }
    });

    document.addEventListener('keydown', e => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
            if (document.querySelector('.admin-section.active')?.id === 'section-adicionar') {
                e.preventDefault();
                document.getElementById('imovel-form')?.requestSubmit();
            }
        }
        if (e.key === 'Escape') {
            closeQuickEdit();
            closeMarketingKit();
        }
    });

    try {
        if (localStorage.getItem('_lb_adm_sidebar_collapsed') === '1') {
            document.body.classList.add('sidebar-collapsed');
        }
    } catch { }

    // Inicializa estado limpo do editor
    resetForm();
}

function resetForm() {
    document.getElementById('imovel-form')?.reset();
    const idEl = document.getElementById('imovel-id');
    if (idEl) idEl.value = '';
    _editorPhotos = [];
    _editorSelos = [];
    _editorFeatures = [];
    _syncTipoUI('Apartamento');
    _syncPrecoUI('normal');
    const anuncioWrap = document.getElementById('anuncio-duracao-wrap');
    if (anuncioWrap) anuncioWrap.style.display = 'none';
    const anuncioPreview = document.getElementById('anuncio-expiracao-preview');
    if (anuncioPreview) anuncioPreview.textContent = '';
    const destChk = document.getElementById('imovel-destaque-check');
    if (destChk) destChk.checked = false;
    clearVideos();
    renderMediaPhotosList();
    renderSelosUI();
    renderFeaturesUI();
    clearFormDirty();
    const t = document.getElementById('btn-submit-text');
    if (t) t.textContent = 'Salvar Imóvel';
    renderLivePreview();
}

async function editImovel(id, options) {
    const opts = options || {};
    const isDuplicate = !!opts.duplicate;
    try {
        const doc = await db.collection('imoveis').doc(id).get();
        if (!doc.exists) { showToast('Imóvel não encontrado', 'error'); return; }
        const d = doc.data();
        const setF = (fieldId, val) => { const el = document.getElementById(fieldId); if (el) el.value = val ?? ''; };

        resetForm();
        setF('imovel-id', isDuplicate ? '' : id);
        setF('imovel-titulo', isDuplicate ? `${d.titulo || 'Imóvel'} (Cópia)` : (d.titulo || ''));
        setF('imovel-legenda', d.legenda || '');
        setF('imovel-descricao', d.descricao || '');
        setF('imovel-bairro', d.bairro || '');
        setF('imovel-localidade', d.localidade || '');
        setF('imovel-tipo', d.tipo || 'Apartamento');
        setF('imovel-status', isDuplicate ? 'disponivel' : (d.status || 'disponivel'));
        setF('imovel-area', d.area || '');
        setF('imovel-area-privativa', d.areaPrivativa ?? '');
        setF('imovel-previsao-entrega', d.previsaoEntrega || '');
        setF('imovel-cta-texto', d.ctaTexto || '');

        // Modo de preço
        const precoModo = d.precoModo || (d.precoTexto && !d.preco ? 'livre' : 'normal');
        setF('imovel-preco-modo', precoModo);
        setF('imovel-preco', d.preco ? Number(d.preco).toLocaleString('pt-BR') : '');
        setF('imovel-preco-texto', d.precoTexto || '');
        setF('imovel-preco-ref', d.preco ? Number(d.preco).toLocaleString('pt-BR') : '');
        setF('imovel-lanc-apartir', d?.lancamento?.aPartirDe ? Number(d.lancamento.aPartirDe).toLocaleString('pt-BR') : '');
        setF('imovel-lanc-entrada', d?.lancamento?.entrada ? Number(d.lancamento.entrada).toLocaleString('pt-BR') : '');
        setF('imovel-lanc-parcelas', d?.lancamento?.parcelas || '');

        // Ficha residencial / terreno
        const isTerreno = (d.tipo === 'Terreno');
        setF('imovel-quartos', d.quartos || '');
        setF('imovel-suites', d.suites || '');
        setF('imovel-banheiros', d.banheiros || '');
        setF('imovel-vagas', d.vagas || '');
        setF('imovel-condominio', d.condominio || '');
        setF('imovel-iptu', isTerreno ? '' : (d.iptu || ''));
        setF('imovel-andar', d.andar ?? '');
        setF('imovel-total-andares', d.totalAndares ?? '');
        setF('imovel-sol', d.sol || '');
        setF('imovel-posicao', d.posicao || '');
        setF('imovel-mobiliado', d.mobiliado || '');
        if (isTerreno) {
            setF('imovel-frente', d.frente ?? '');
            setF('imovel-zoneamento', d.zoneamento || '');
            setF('imovel-topografia', d.topografia || '');
            setF('imovel-preco-tipo', d.precoTipo || 'total');
            setF('imovel-iptu-terreno', d.iptu || '');
        }
        _syncTipoUI(d.tipo || 'Apartamento');
        _syncPrecoUI(precoModo);

        // Destaque
        const destChk = document.getElementById('imovel-destaque-check');
        if (destChk) destChk.checked = isDuplicate ? false : (d.destaque === true);

        // Selos e Diferenciais
        _editorSelos = Array.isArray(d.selos) ? [...d.selos] : (d.selo ? [d.selo] : []);
        _editorFeatures = Array.isArray(d.diferenciais) ? [...d.diferenciais] : [];
        renderSelosUI();
        renderFeaturesUI();

        // Fotos (garante que d.imagem seja a capa [0] sem duplicação)
        const fotoSet = [];
        if (d.imagem && String(d.imagem).trim()) fotoSet.push(String(d.imagem).trim());
        if (Array.isArray(d.fotos)) {
            d.fotos.forEach(f => {
                const u = String(f || '').trim();
                if (u && !fotoSet.includes(u)) fotoSet.push(u);
            });
        }
        _editorPhotos = fotoSet;
        renderMediaPhotosList();

        // Vídeos
        const vContainer = document.getElementById('videos-inputs-container');
        if (vContainer) vContainer.innerHTML = '';
        const videoList = Array.isArray(d.videos) && d.videos.length ? d.videos : (d.video ? [d.video] : []);
        if (videoList.length) {
            videoList.forEach(v => addVideoInput(v, { silent: true }));
        } else {
            addVideoInput('', { silent: true });
        }

        // Anúncio flutuante
        setF('imovel-anuncio-ativo', (!isDuplicate && d.anuncioAtivo) ? 'true' : 'false');
        setF('imovel-anuncio-duracao', d.anuncioDuracao ?? 30);
        const duracaoWrap = document.getElementById('anuncio-duracao-wrap');
        if (duracaoWrap) duracaoWrap.style.display = (!isDuplicate && d.anuncioAtivo) ? '' : 'none';
        const preview = document.getElementById('anuncio-expiracao-preview');
        if (preview) {
            if (!isDuplicate && d.anuncioExpiraEm) {
                const expDate = new Date(d.anuncioExpiraEm);
                preview.textContent = expDate < new Date()
                    ? 'Anúncio expirado em ' + expDate.toLocaleDateString('pt-BR')
                    : 'Expira em: ' + expDate.toLocaleDateString('pt-BR');
            } else {
                preview.textContent = '';
            }
        }

        const submitTxt = document.getElementById('btn-submit-text');
        if (submitTxt) submitTxt.textContent = isDuplicate ? 'Salvar Cópia como Novo' : 'Atualizar Imóvel';
        clearFormDirty();
        if (isDuplicate) markFormDirty();
        showSection('adicionar');
        renderLivePreview();
    } catch (e) { showToast('Erro ao carregar imóvel', 'error'); console.error(e); }
}

// ========== MOBILE NAVIGATION ==========
function mobileNav(section, el) {
    if (section === 'adicionar') novoImovel();
    else showSection(section);
    document.querySelectorAll('.mobile-nav-item').forEach(b => b.classList.remove('active'));
    if (el) el.classList.add('active');
}

function toggleMobileMoreMenu(btn) {
    const menu = document.getElementById('mobile-more-menu');
    if (menu) menu.classList.toggle('open');
}

function closeMobileMoreMenu() {
    const menu = document.getElementById('mobile-more-menu');
    if (menu) menu.classList.remove('open');
}

function mobileNavMore(section) {
    closeMobileMoreMenu();
    showSection(section);
    document.querySelectorAll('.mobile-nav-item').forEach(b => b.classList.remove('active'));
}

function syncMobileBadges() {
    const badgeI = document.getElementById('mobile-badge-imoveis');
    const badgeL = document.getElementById('mobile-badge-lixeira');
    const iCount = imoveisData.length;
    const lCount = lixeiraData.length;
    if (badgeI) { badgeI.textContent = iCount > 0 ? iCount : ''; badgeI.style.display = iCount > 0 ? 'flex' : 'none'; }
    if (badgeL) { badgeL.textContent = lCount > 0 ? lCount : ''; badgeL.style.display = lCount > 0 ? 'flex' : 'none'; }
}

// ========== UTILS ==========
function setEl(id, val) { const el = document.getElementById(id); if (el) el.textContent = val; }
function showToast(message, type = 'success') {
    const toast = document.getElementById('toast'), msg = document.getElementById('toast-message'), icon = toast.querySelector('i');
    msg.textContent = message;
    if (type === 'error') { toast.style.borderColor = 'rgba(239,68,68,0.3)'; icon.className = 'fas fa-exclamation-circle'; icon.style.color = 'var(--red)'; }
    else if (type === 'warning') { toast.style.borderColor = 'rgba(245,158,11,0.3)'; icon.className = 'fas fa-exclamation-triangle'; icon.style.color = 'var(--amber)'; }
    else { toast.style.borderColor = 'rgba(34,197,94,0.3)'; icon.className = 'fas fa-check-circle'; icon.style.color = 'var(--green)'; }
    toast.classList.add('active'); setTimeout(() => toast.classList.remove('active'), 3200);
}

// ========== INIT ==========
document.addEventListener('DOMContentLoaded', () => {
    if (!initFirebase()) return;
    setupAuthListener(); setupLoginForm(); setupNavigation(); setupFormListeners();
    auth.onAuthStateChanged(u => { if (u) startRealtimeListeners(); else stopRealtimeListeners(); });
    document.getElementById('delete-modal')?.addEventListener('click', e => { if (e.target === e.currentTarget) closeDeleteModal(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closeDeleteModal(); });
    updateLastRefreshIndicator();

});

// ========== INDICADOR DE ÚLTIMA ATUALIZAÇÃO ==========
function updateLastRefreshIndicator() {
    const el = document.getElementById('last-refresh');
    if (el) {
        el.textContent = '⟳ ' + new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        el.style.display = 'inline-flex';
    }
}

// ========== LISTENERS TEMPO REAL (onSnapshot completo) ==========
let _imoveisListener = null;
let _lixeiraListener = null;
let _visitasListener = null;
let _linksListener = null;
let _imoveisInitialized = false;
let _lixeiraInitialized = false;

function startRealtimeListeners() {
    // ---- IMÓVEIS ----
    if (!_imoveisListener) {
        _imoveisListener = db.collection('imoveis').orderBy('createdAt', 'desc').onSnapshot(snap => {
            const newData = snap.docs.map(d => ({ id: d.id, ...d.data() }));
            const wasInit = _imoveisInitialized;
            _imoveisInitialized = true;

            if (wasInit) {
                // Detectar mudanças e notificar
                snap.docChanges().forEach(change => {
                    if (change.type === 'added') showNotification('🏠 Novo imóvel adicionado', change.doc.data().titulo || '', 'green');
                    if (change.type === 'modified') showNotification('✏️ Imóvel atualizado', change.doc.data().titulo || '', 'amber');
                    if (change.type === 'removed') showNotification('🗑️ Imóvel removido', change.doc.data().titulo || '', 'red');
                });
            }

            imoveisData = newData;
            updateLastRefreshIndicator();

            // Atualiza UI conforme a seção ativa
            const activeSection = document.querySelector('.admin-section.active')?.id;
            updateDashboardSummaryMetrics();
            updateQuickPillsCounts();
            updateBairrosDatalist();
            if (activeSection === 'section-dashboard') {
                syncMobileBadges();
                renderBairrosChart('bairros-chart');
                renderRecentList('ultimos-imoveis', 5);
            } else if (activeSection === 'section-imoveis') {
                applyImoveisFilter();
                updateBairroFilter(imoveisData);
            }
            // Analytics e Visitas NÃO são atualizados automaticamente —
            // o usuário pode estar lendo o relatório. Só atualiza ao navegar para a seção.
            // Sempre atualiza badge
            setEl('badge-imoveis', imoveisData.length);
            syncMobileBadges();
        }, err => console.warn('Listener imóveis:', err));
    }

    // ---- LIXEIRA ----
    if (!_lixeiraListener) {
        _lixeiraListener = db.collection('lixeira').onSnapshot(snap => {
            lixeiraData = snap.docs.map(d => ({ id: d.id, ...d.data() }));
            const lCount = lixeiraData.length;
            const badgeEl = document.getElementById('badge-lixeira');
            if (badgeEl) { badgeEl.textContent = lCount > 0 ? lCount : ''; badgeEl.style.display = lCount > 0 ? '' : 'none'; }
            syncMobileBadges();

            // Atualiza lixeira se seção ativa
            const activeSection = document.querySelector('.admin-section.active')?.id;
            if (activeSection === 'section-lixeira') renderLixeiraTable(lixeiraData);
        }, err => console.warn('Listener lixeira:', err));
    }

    // ---- VISITAS (notificação de novo visitante + refresh do relatório) ----
    if (!_visitasListener) {
        let _visitasInit = false;
        _visitasListener = db.collection('visitas').orderBy('timestamp', 'desc').limit(1).onSnapshot(snap => {
            if (!_visitasInit) { _visitasInit = true; return; }
            snap.docChanges().forEach(change => {
                if (change.type === 'added') {
                    const v = change.doc.data();
                    const ua = parseUA(v.userAgent || '');
                    showNotification('👀 Novo visitante', `${v.page || 'Site'} — ${ua.browser} · ${ua.os} · ${ua.device}`, 'blue');
                    updateLastRefreshIndicator();
                    // Atualiza só o dashboard se estiver visível — NÃO recarrega o relatório de visitas
                    const activeSection = document.querySelector('.admin-section.active')?.id;
                    if (activeSection === 'section-dashboard') loadDashboardVisitas();
                }
            });
        }, err => console.warn('Listener visitas:', err));
    }

    // ---- LINKS COPIADOS ----
    if (!_linksListener) {
        let _linksInit = false;
        _linksListener = db.collection('links_copiados').orderBy('timestamp', 'desc').limit(1).onSnapshot(snap => {
            if (!_linksInit) { _linksInit = true; return; }
            snap.docChanges().forEach(change => {
                if (change.type === 'added') {
                    const v = change.doc.data();
                    showNotification('🔗 Link copiado!', `"${v.titulo || 'Imóvel'}" — ${v.deviceId ? v.deviceId.slice(0, 14) + '…' : ''}`, 'green');
                    // Push notification do OS
                    sendPushNotification('🔗 Link Copiado — LB Imóveis', `"${v.titulo || 'Imóvel'}" foi compartilhado!`);
                    const activeSection = document.querySelector('.admin-section.active')?.id;
                    if (activeSection === 'section-dashboard') loadDashboardVisitas();
                }
            });
        }, err => console.warn('Listener links:', err));
    }

    // ---- VISITANTES RT + LEADS + CHAT LOGS ----
    startVisitasRT();
    startLeadsListener();
    startChatLogsListener();
}

function stopRealtimeListeners() {
    if (_imoveisListener) { _imoveisListener(); _imoveisListener = null; _imoveisInitialized = false; }
    if (_lixeiraListener) { _lixeiraListener(); _lixeiraListener = null; _lixeiraInitialized = false; }
    if (_visitasListener) { _visitasListener(); _visitasListener = null; }
    if (_linksListener) { _linksListener(); _linksListener = null; }
    if (_presencaListener) { _presencaListener(); _presencaListener = null; }
    if (_presencaTick) { clearInterval(_presencaTick); _presencaTick = null; }
    _presencaCacheDocs = [];
    stopVisitasRT();
    if (_leadsListener) { _leadsListener(); _leadsListener = null; }
}

// ══════════════════════════════════════════════════════════
//  SISTEMA DE NOTIFICAÇÕES — FILA ROBUSTA (SEM BUG)
//  Notificações em fila nunca ficam presas na tela
// ══════════════════════════════════════════════════════════
const _notifQueue = [];
let _notifActive = false;

function showNotification(title, body, color = 'blue') {
    _notifQueue.push({ title, body, color });
    if (!_notifActive) _processNextNotif();
}

function _processNextNotif() {
    if (!_notifQueue.length) { _notifActive = false; return; }
    _notifActive = true;
    const { title, body, color } = _notifQueue.shift();
    const colors = { blue: 'var(--accent)', green: 'var(--green)', amber: 'var(--amber)', red: 'var(--red)', purple: 'var(--purple)' };
    const c = colors[color] || colors.blue;

    let el = document.getElementById('_realtime-notif');
    if (!el) {
        el = document.createElement('div');
        el.id = '_realtime-notif';
        el.style.cssText = `
            position:fixed;bottom:5.5rem;right:1.5rem;z-index:9999;
            min-width:260px;max-width:320px;
            background:var(--bg-elevated);border-radius:var(--radius);padding:.9rem 1.1rem;
            box-shadow:var(--shadow-lg);display:flex;gap:.75rem;align-items:flex-start;
            will-change:transform;`;
        document.body.appendChild(el);
    }

    // Reseta posição instantaneamente, depois anima
    el.style.transition = 'none';
    el.style.transform = 'translateX(calc(100% + 2.5rem))';
    el.style.borderLeft = `3px solid ${c}`;
    el.innerHTML = `
        <div style="width:8px;height:8px;border-radius:50%;background:${c};margin-top:.35rem;
            flex-shrink:0;box-shadow:0 0 8px ${c};animation:pulse 1.2s infinite;"></div>
        <div style="flex:1;min-width:0;">
            <div style="font-weight:600;font-size:.82rem;color:var(--text-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${title}</div>
            <div style="font-size:.74rem;color:var(--text-secondary);margin-top:.12rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${body}</div>
        </div>
        <button onclick="_dismissNotif()" style="background:none;border:none;color:var(--text-muted);cursor:pointer;padding:0;font-size:.75rem;flex-shrink:0;align-self:center;opacity:.6;" title="Fechar">✕</button>`;

    // Force reflow → anima entrada
    void el.offsetWidth;
    el.style.transition = 'transform .35s cubic-bezier(.22,1,.36,1)';
    el.style.transform = 'translateX(0)';

    // Auto-saída após 4.2s
    el._hideTimer = setTimeout(() => _hideNotif(el), 4200);

    // Clique no card fecha
    el.onclick = (e) => { if (!e.target.closest('button')) _dismissNotif(); };
}

function _hideNotif(el) {
    if (!el) return;
    clearTimeout(el._hideTimer);
    el.style.transition = 'transform .35s cubic-bezier(.22,1,.36,1)';
    el.style.transform = 'translateX(calc(100% + 2.5rem))';
    setTimeout(() => {
        _notifActive = false;
        _processNextNotif();
    }, 380);
}

function _dismissNotif() {
    const el = document.getElementById('_realtime-notif');
    if (el) _hideNotif(el);
}

// ========== LINKS COPIADOS — RELATÓRIO ==========
async function loadLinksCopiados() {
    if (!db) return;
    try {
        const snap = await db.collection('links_copiados').orderBy('timestamp', 'desc').limit(100).get();
        const data = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        return data;
    } catch (e) { return []; }
}

// ========== PERFIL DE VISITANTE ==========
async function loadPerfilVisitante() {
    const loading = document.getElementById('perfil-loading');
    const content = document.getElementById('perfil-content');
    if (loading) loading.style.display = 'flex';
    if (content) content.style.display = 'none';
    try {
        const [visitasSnap, imoveisSnap, imoveisListSnap, linksSnap, tempoPermSnap, tempoImovelSnap, nicksSnap] = await Promise.all([
            db.collection('visitas').orderBy('timestamp', 'desc').get(),
            db.collection('visitas_imoveis').orderBy('timestamp', 'desc').get(),
            db.collection('imoveis').get(),
            db.collection('links_copiados').orderBy('timestamp', 'desc').get(),
            db.collection('tempo_permanencia').get(),
            db.collection('tempo_imovel').get().catch(() => ({ docs: [] })),
            db.collection('visitantes_nicks').get().catch(() => ({ docs: [] }))
        ]);
        const visitas = visitasSnap.docs.map(d => ({ id: d.id, ...d.data() }));
        const imoveisViews = imoveisSnap.docs.map(d => ({ id: d.id, ...d.data() }));
        const linksCopiados = linksSnap.docs.map(d => ({ id: d.id, ...d.data() }));
        const tempoPerm = tempoPermSnap?.docs ? tempoPermSnap.docs.map(d => d.data()) : [];
        const tempoImovel = tempoImovelSnap?.docs ? tempoImovelSnap.docs.map(d => d.data()) : [];
        const imoveis = {};
        imoveisListSnap.docs.forEach(d => { imoveis[d.id] = d.data(); });
        const nickByDevice = {};
        (nicksSnap.docs || []).forEach(d => {
            const n = String((d.data().nick || '')).trim();
            if (n) nickByDevice[d.id] = n;
        });
        if (loading) loading.style.display = 'none';
        if (content) content.style.display = 'block';
        renderPerfilVisitante(visitas, imoveisViews, imoveis, linksCopiados, tempoPerm, tempoImovel, nickByDevice);
        // Carrega gráfico de performance logo após renderizar
        setTimeout(loadPerformanceImovel, 200);
    } catch (e) {
        console.error('Erro ao carregar perfil:', e);
        showToast('Erro ao carregar perfil', 'error');
        if (loading) loading.style.display = 'none';
    }
}

function renderPerfilVisitante(visitas, imoveisViews, imoveisCatalog, linksCopiados, tempoPerm, tempoImovel, nickByDevice = {}) {
    linksCopiados = linksCopiados || [];
    tempoPerm = tempoPerm || [];
    tempoImovel = tempoImovel || [];
    const content = document.getElementById('perfil-content');

    const formatTimeSpent = (seconds) => {
        if (!seconds) return '—';
        if (seconds < 60) return `${Math.floor(seconds)}s`;
        const m = Math.floor(seconds / 60);
        const s = Math.floor(seconds % 60);
        return `${m}m ${s}s`;
    };

    // Agrupa visitas por deviceId
    const devMap = {};
    visitas.forEach(v => {
        if (!devMap[v.deviceId]) devMap[v.deviceId] = { deviceId: v.deviceId, pages: [], firstSeen: v.date, lastSeen: v.date, ua: v.userAgent, totalTime: 0 };
        devMap[v.deviceId].pages.push(v.page);
        if (v.date < devMap[v.deviceId].firstSeen) devMap[v.deviceId].firstSeen = v.date;
        if (v.date > devMap[v.deviceId].lastSeen) devMap[v.deviceId].lastSeen = v.date;
    });

    // Calcula tempos totais por deviceId
    tempoPerm.forEach(t => {
        if (!devMap[t.deviceId]) devMap[t.deviceId] = { deviceId: t.deviceId, pages: [], firstSeen: t.date, lastSeen: t.date, ua: '', totalTime: 0 };
        devMap[t.deviceId].totalTime += (Number(t.timeSpent) || 0);
    });

    // Imóveis vistos por device
    imoveisViews.forEach(v => {
        if (!devMap[v.deviceId]) devMap[v.deviceId] = { deviceId: v.deviceId, pages: [], firstSeen: v.date, lastSeen: v.date, ua: '', totalTime: 0 };
        if (!devMap[v.deviceId].imoveisVistos) devMap[v.deviceId].imoveisVistos = [];

        let imovelTime = 0;
        tempoImovel.forEach(t => {
            if (t.deviceId === v.deviceId && t.imovelId === v.imovelId) {
                imovelTime += (Number(t.timeSpent) || 0);
            }
        });

        devMap[v.deviceId].imoveisVistos.push({ id: v.imovelId, titulo: v.titulo, bairro: v.bairro, date: v.date, timeSpent: imovelTime });
    });

    // Links copiados por device
    const linksByDevice = {};
    linksCopiados.forEach(v => {
        if (!linksByDevice[v.deviceId]) linksByDevice[v.deviceId] = [];
        linksByDevice[v.deviceId].push({ titulo: v.titulo, imovelId: v.imovelId, date: v.date });
        if (!devMap[v.deviceId]) devMap[v.deviceId] = { deviceId: v.deviceId, pages: [], firstSeen: v.date, lastSeen: v.date, ua: '', totalTime: 0 };
    });

    // Top imóveis mais vistos
    const imovelCount = {};
    imoveisViews.forEach(v => {
        if (!imovelCount[v.imovelId]) imovelCount[v.imovelId] = { id: v.imovelId, titulo: v.titulo, bairro: v.bairro, count: 0, devices: new Set() };
        imovelCount[v.imovelId].count++;
        imovelCount[v.imovelId].devices.add(v.deviceId);
    });
    const topImoveis = Object.values(imovelCount).sort((a, b) => b.count - a.count).slice(0, 10);

    // Top links copiados
    const linkCount = {};
    linksCopiados.forEach(v => {
        const k = v.imovelId || v.titulo;
        if (!linkCount[k]) linkCount[k] = { titulo: v.titulo || k, count: 0, devices: new Set() };
        linkCount[k].count++;
        linkCount[k].devices.add(v.deviceId);
    });
    const topLinks = Object.values(linkCount).sort((a, b) => b.count - a.count).slice(0, 5);

    const devices = Object.values(devMap).sort((a, b) => (b.lastSeen || '') > (a.lastSeen || '') ? 1 : -1);

    content.innerHTML = `
    <div class="stats-grid" style="margin-bottom:1.5rem;">
        <div class="stat-card"><div class="stat-icon blue"><i class="fas fa-fingerprint"></i></div><div class="stat-info"><span class="stat-value">${devices.length}</span><span class="stat-label">Dispositivos Únicos</span></div></div>
        <div class="stat-card"><div class="stat-icon green"><i class="fas fa-building"></i></div><div class="stat-info"><span class="stat-value">${imoveisViews.length}</span><span class="stat-label">Views de Imóveis</span></div></div>
        <div class="stat-card"><div class="stat-icon purple"><i class="fas fa-link"></i></div><div class="stat-info"><span class="stat-value">${linksCopiados.length}</span><span class="stat-label">Links Copiados</span></div></div>
        <div class="stat-card"><div class="stat-icon amber"><i class="fas fa-fire"></i></div><div class="stat-info"><span class="stat-value">${topImoveis[0]?.titulo?.split(' ').slice(0, 2).join(' ') || '—'}</span><span class="stat-label">Imóvel Mais Visto</span></div></div>
    </div>

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem;margin-bottom:1.5rem;">
        <!-- TOP IMÓVEIS MAIS VISTOS -->
        <div class="dashboard-card">
            <h3 style="margin-bottom:1rem;"><i class="fas fa-fire" style="color:var(--amber)"></i> Imóveis Mais Vistos</h3>
            ${topImoveis.length ? `<div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:.82rem;">
                <thead><tr style="border-bottom:1px solid var(--border);">
                    <th style="padding:.5rem .6rem;text-align:left;color:var(--text-muted);font-weight:500;">#</th>
                    <th style="padding:.5rem .6rem;text-align:left;color:var(--text-muted);font-weight:500;">Imóvel</th>
                    <th style="padding:.5rem .6rem;text-align:center;color:var(--text-muted);font-weight:500;">Views</th>
                    <th style="padding:.5rem .6rem;text-align:center;color:var(--text-muted);font-weight:500;">Devs</th>
                </tr></thead>
                <tbody>${topImoveis.map((im, i) => `<tr style="border-bottom:1px solid var(--border);" onmouseover="this.style.background='var(--bg-elevated)'" onmouseout="this.style.background=''">
                    <td style="padding:.5rem .6rem;color:var(--text-muted);">${i + 1}</td>
                    <td style="padding:.5rem .6rem;color:var(--text-primary);font-weight:500;font-size:.8rem;">${im.titulo || im.id}</td>
                    <td style="padding:.5rem .6rem;text-align:center;"><span style="background:var(--amber-soft);color:var(--amber);padding:.15rem .6rem;border-radius:99px;font-weight:700;">${im.count}</span></td>
                    <td style="padding:.5rem .6rem;text-align:center;color:var(--text-secondary);">${im.devices.size}</td>
                </tr>`).join('')}</tbody>
            </table></div>` : '<p style="color:var(--text-muted);font-size:.83rem;padding:1rem 0;">Nenhum imóvel visualizado ainda</p>'}
        </div>

        <!-- LINKS MAIS COPIADOS -->
        <div class="dashboard-card">
            <h3 style="margin-bottom:1rem;"><i class="fas fa-link" style="color:var(--purple)"></i> Links Mais Copiados</h3>
            ${topLinks.length ? `<div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:.82rem;">
                <thead><tr style="border-bottom:1px solid var(--border);">
                    <th style="padding:.5rem .6rem;text-align:left;color:var(--text-muted);font-weight:500;">#</th>
                    <th style="padding:.5rem .6rem;text-align:left;color:var(--text-muted);font-weight:500;">Imóvel</th>
                    <th style="padding:.5rem .6rem;text-align:center;color:var(--text-muted);font-weight:500;">Cópias</th>
                    <th style="padding:.5rem .6rem;text-align:center;color:var(--text-muted);font-weight:500;">Devs</th>
                </tr></thead>
                <tbody>${topLinks.map((lk, i) => `<tr style="border-bottom:1px solid var(--border);" onmouseover="this.style.background='var(--bg-elevated)'" onmouseout="this.style.background=''">
                    <td style="padding:.5rem .6rem;color:var(--text-muted);">${i + 1}</td>
                    <td style="padding:.5rem .6rem;color:var(--text-primary);font-weight:500;font-size:.8rem;">${lk.titulo || '—'}</td>
                    <td style="padding:.5rem .6rem;text-align:center;"><span style="background:var(--purple-soft);color:var(--purple);padding:.15rem .6rem;border-radius:99px;font-weight:700;">${lk.count}</span></td>
                    <td style="padding:.5rem .6rem;text-align:center;color:var(--text-secondary);">${lk.devices.size}</td>
                </tr>`).join('')}</tbody>
            </table></div>` : '<p style="color:var(--text-muted);font-size:.83rem;padding:1rem 0;">Nenhum link copiado ainda</p>'}
        </div>
    </div>

    <!-- PERFIL POR DISPOSITIVO -->
    <div class="dashboard-card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem;flex-wrap:wrap;gap:.5rem;">
            <h3><i class="fas fa-users"></i> Perfil por Dispositivo</h3>
            <span style="font-size:.78rem;color:var(--text-muted);">${devices.length} visitante(s) — clique para expandir</span>
        </div>
        ${devices.length === 0 ? '<p style="color:var(--text-muted);text-align:center;padding:2rem;">Nenhum visitante ainda</p>' :
            devices.map((dev, idx) => {
                const ua = parseUA(dev.ua || '');
                const uniquePages = [...new Set(dev.pages)];
                const imVisto = dev.imoveisVistos || [];
                const linksDev = linksByDevice[dev.deviceId] || [];
                const apelido = nickByDevice[dev.deviceId] || '';
                return `
            <div style="border:1px solid var(--border);border-radius:var(--radius);padding:1rem;margin-bottom:.7rem;cursor:pointer;transition:border-color .2s,background .2s;" onmouseover="this.style.background='rgba(255,255,255,0.02)'" onmouseout="this.style.background=''" onclick="this.querySelector('.dev-detail').style.display=this.querySelector('.dev-detail').style.display==='none'?'block':'none'">
                <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:.5rem;">
                    <div style="display:flex;align-items:center;gap:.7rem;">
                        <span style="font-size:1.1rem;">${deviceIcon(ua.device)}</span>
                        <div>
                            ${apelido ? `<div style="font-weight:700;color:var(--accent);font-size:.92rem;margin-bottom:.15rem;">👤 ${escHtml(apelido)}</div>` : ''}
                            <div style="font-family:monospace;font-size:.72rem;color:var(--text-muted);">${(dev.deviceId || '').slice(0, 26)}…</div>
                            <div style="font-size:.78rem;color:var(--text-secondary);margin-top:.1rem;">${ua.browser} · ${ua.os}</div>
                        </div>
                    </div>
                    <div style="display:flex;gap:.4rem;align-items:center;flex-wrap:wrap;">
                        ${dev.totalTime > 0 ? `<span style="background:var(--blue-soft);color:var(--blue);padding:.2rem .6rem;border-radius:99px;font-size:.7rem;font-weight:600;" title="Tempo total no site"><i class="fas fa-clock"></i> ${formatTimeSpent(dev.totalTime)}</span>` : ''}
                        ${uniquePages.map(p => pageBadge(p)).join('')}
                        ${imVisto.length ? `<span style="background:var(--amber-soft);color:var(--amber);padding:.2rem .6rem;border-radius:99px;font-size:.7rem;font-weight:600;"><i class="fas fa-building"></i> ${imVisto.length}</span>` : ''}
                        ${linksDev.length ? `<span style="background:var(--purple-soft);color:var(--purple);padding:.2rem .6rem;border-radius:99px;font-size:.7rem;font-weight:600;"><i class="fas fa-link"></i> ${linksDev.length}</span>` : ''}
                        <span style="font-size:.72rem;color:var(--text-muted);">↩ ${dev.lastSeen || '—'}</span>
                        <i class="fas fa-chevron-down" style="color:var(--text-muted);font-size:.65rem;"></i>
                    </div>
                </div>
                <div class="dev-detail" style="display:none;margin-top:.9rem;padding-top:.9rem;border-top:1px solid var(--border);">
                    <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:1rem;">
                        <div>
                            <div style="font-size:.7rem;color:var(--text-muted);margin-bottom:.35rem;text-transform:uppercase;letter-spacing:.06em;">Páginas visitadas</div>
                            ${uniquePages.map(p => `<div style="padding:.25rem 0;color:var(--text-secondary);font-size:.8rem;"><i class="fas fa-check" style="color:var(--green);margin-right:.35rem;font-size:.65rem;"></i>${p}</div>`).join('')}
                        </div>
                        <div>
                            <div style="font-size:.7rem;color:var(--text-muted);margin-bottom:.35rem;text-transform:uppercase;letter-spacing:.06em;">Imóveis vistos</div>
                            ${imVisto.length ? imVisto.map(iv => `<div style="padding:.25rem 0;font-size:.78rem;color:var(--text-secondary);display:flex;justify-content:space-between;align-items:center;"><span>${iv.titulo || iv.id} <span style="color:var(--text-muted);font-size:.7rem;">· ${iv.date || ''}</span></span> ${iv.timeSpent > 0 ? `<span style="font-size:.7rem;color:var(--text-muted);background:var(--bg-surface);padding:.1rem .4rem;border-radius:4px;"><i class="far fa-clock"></i> ${formatTimeSpent(iv.timeSpent)}</span>` : ''}</div>`).join('') : '<span style="color:var(--text-muted);font-size:.78rem;">Nenhum</span>'}
                        </div>
                        <div>
                            <div style="font-size:.7rem;color:var(--text-muted);margin-bottom:.35rem;text-transform:uppercase;letter-spacing:.06em;">Links copiados</div>
                            ${linksDev.length ? linksDev.map(lk => `<div style="padding:.25rem 0;font-size:.78rem;"><i class="fas fa-link" style="color:var(--purple);margin-right:.3rem;font-size:.65rem;"></i><span style="color:var(--text-secondary);">${lk.titulo || 'Imóvel'}</span> <span style="color:var(--text-muted);font-size:.7rem;">· ${lk.date || ''}</span></div>`).join('') : '<span style="color:var(--text-muted);font-size:.78rem;">Nenhum</span>'}
                        </div>
                    </div>
                    <div style="margin-top:.6rem;font-size:.68rem;color:var(--text-muted);">1º acesso: ${dev.firstSeen || '—'} · ${(dev.ua || '').slice(0, 90)}</div>
                </div>
            </div>`;
            }).join('')}
    </div>`;
}

// ========== CONFIGURAÇÕES DO SITE ==========
async function loadSiteConfig() {
    const loading = document.getElementById('site-loading');
    const content = document.getElementById('site-content');
    if (loading) loading.style.display = 'flex';
    if (content) content.style.display = 'none';
    let cfg = {};
    try { const doc = await db.collection('config').doc('site').get(); if (doc.exists) cfg = doc.data(); } catch (e) { }
    if (loading) loading.style.display = 'none';
    if (content) content.style.display = 'block';
    content.innerHTML = `
    <div style="max-width:820px;">
        <div class="dashboard-card" style="margin-bottom:1.2rem;">
            <h3 style="margin-bottom:1rem;"><i class="fas fa-toggle-on"></i> Controle do Conteúdo Público</h3>
            <div style="display:flex;flex-direction:column;gap:.8rem;">
                <label class="fx-toggle" style="justify-content:space-between;gap:1rem;">
                    <span style="color:var(--text-secondary);font-size:.85rem;">
                        <strong style="color:var(--text-primary);">Permitir dados de exemplo no site público</strong><br>
                        <span style="color:var(--text-muted);font-size:.75rem;">Se o Firebase falhar, o site pode (opcionalmente) mostrar imóveis de exemplo. Desligado por padrão.</span>
                    </span>
                    <input type="checkbox" id="cfg-public-fallback" ${cfg?.conteudoPublico?.fallbackExemplos ? 'checked' : ''}>
                </label>

                <label class="fx-toggle" style="justify-content:space-between;gap:1rem;">
                    <span style="color:var(--text-secondary);font-size:.85rem;">
                        <strong style="color:var(--text-primary);">Importar imóveis de exemplo automaticamente no painel</strong><br>
                        <span style="color:var(--text-muted);font-size:.75rem;">Só use para testes. Se ligado e seu banco estiver vazio, o painel pode importar exemplos.</span>
                    </span>
                    <input type="checkbox" id="cfg-auto-seed" ${cfg?.conteudoPublico?.autoSeedExemplos ? 'checked' : ''}>
                </label>

                <div style="display:flex;gap:.6rem;flex-wrap:wrap;">
                    <button onclick="seedStaticImoveis();showToast('Importando exemplos...','info')" class="btn-secondary" style="justify-content:flex-start;gap:.7rem;">
                        <i class="fas fa-database" style="color:var(--amber)"></i> Importar exemplos (manual)
                    </button>
                    <span style="color:var(--text-muted);font-size:.74rem;align-self:center;">Não afeta anúncios. Anúncios só aparecem quando <code style="background:var(--bg-elevated);padding:.08rem .35rem;border-radius:6px;border:1px solid var(--border);">anuncioAtivo=true</code> no imóvel.</span>
                </div>
            </div>
        </div>

        <div class="dashboard-card" style="margin-bottom:1.2rem;">
            <h3 style="margin-bottom:1rem;"><i class="fas fa-bullhorn"></i> Barra de Urgência (Topo do Site)</h3>
            <div style="display:flex;flex-direction:column;gap:.9rem;">
                <label class="fx-toggle" style="justify-content:space-between;gap:1rem;">
                    <span style="color:var(--text-secondary);font-size:.85rem;">
                        <strong style="color:var(--text-primary);">Ativar barra de urgência</strong><br>
                        <span style="color:var(--text-muted);font-size:.75rem;">Aparece no site público apenas quando estiver ativada aqui.</span>
                    </span>
                    <input type="checkbox" id="cfg-urg-ativo" ${(cfg.urgencyBar && cfg.urgencyBar.ativo) ? 'checked' : ''}>
                </label>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem;">
                    <div class="form-group" style="grid-column:1/-1;">
                        <label class="form-label">Texto</label>
                        <input type="text" id="cfg-urg-texto" class="form-control" value="${(cfg.urgencyBar && cfg.urgencyBar.texto) ? String(cfg.urgencyBar.texto).replace(/"/g, '&quot;') : ''}" placeholder="Ex: Novos imóveis disponíveis hoje!">
                    </div>
                    <div class="form-group">
                        <label class="form-label">Bairro (opcional)</label>
                        <input type="text" id="cfg-urg-bairro" class="form-control" value="${(cfg.urgencyBar && cfg.urgencyBar.bairro) ? String(cfg.urgencyBar.bairro).replace(/"/g, '&quot;') : ''}" placeholder="Ex: Ipanema">
                    </div>
                    <div class="form-group">
                        <label class="form-label">Link (opcional)</label>
                        <input type="text" id="cfg-urg-link" class="form-control" value="${(cfg.urgencyBar && cfg.urgencyBar.link) ? String(cfg.urgencyBar.link).replace(/"/g, '&quot;') : ''}" placeholder="Ex: imoveis.html">
                    </div>
                </div>
            </div>
        </div>

        <div class="dashboard-card" style="margin-bottom:1.2rem;">
            <h3 style="margin-bottom:1rem;"><i class="fas fa-user"></i> Informações Pessoais</h3>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem;">
                <div class="form-group"><label class="form-label">Nome do Corretor</label><input type="text" id="cfg-nome" class="form-control" value="${cfg.nome || 'Leandro Bomfim'}"></div>
                <div class="form-group"><label class="form-label">CRECI</label><input type="text" id="cfg-creci" class="form-control" value="${cfg.creci || ''}"></div>
                <div class="form-group"><label class="form-label">WhatsApp (com DDI)</label><input type="text" id="cfg-whatsapp" class="form-control" value="${cfg.whatsapp || '5521981424469'}"></div>
                <div class="form-group"><label class="form-label">Email de Contato</label><input type="email" id="cfg-email" class="form-control" value="${cfg.emailContato || ''}"></div>
                <div class="form-group" style="grid-column:1/-1;"><label class="form-label">Foto de Perfil (URL)</label><input type="text" id="cfg-foto" class="form-control" value="${cfg.fotoPerfil || 'https://files.catbox.moe/nqdyup.png'}"></div>
            </div>
        </div>
        <div class="dashboard-card" style="margin-bottom:1.2rem;">
            <h3 style="margin-bottom:1rem;"><i class="fas fa-star"></i> Números do Hero</h3>
            <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:1rem;">
                <div class="form-group"><label class="form-label">Anos de Experiência</label><input type="number" id="cfg-anos" class="form-control" value="${cfg.anosExperiencia || 6}"></div>
                <div class="form-group"><label class="form-label">Imóveis Negociados</label><input type="number" id="cfg-imoveis-neg" class="form-control" value="${cfg.imoveisNegociados || 20}"></div>
                <div class="form-group"><label class="form-label">% Satisfação</label><input type="number" id="cfg-satisfacao" class="form-control" value="${cfg.satisfacao || 100}"></div>
            </div>
        </div>
        <div class="dashboard-card" style="margin-bottom:1.2rem;">
            <h3 style="margin-bottom:1rem;"><i class="fas fa-pen"></i> Textos do Site</h3>
            <div style="display:flex;flex-direction:column;gap:1rem;">
                <div class="form-group"><label class="form-label">Título do Hero</label><input type="text" id="cfg-hero-titulo" class="form-control" value="${cfg.heroTitulo || 'Transformando Sonhos em Endereços'}"></div>
                <div class="form-group"><label class="form-label">Descrição do Hero</label><textarea id="cfg-hero-desc" class="form-control" rows="3">${cfg.heroDesc || 'Com mais de 6 anos de experiência no mercado imobiliário...'}</textarea></div>
                <div class="form-group"><label class="form-label">Destaque velocidade (ex: 47%)</label><input type="text" id="cfg-velocidade" class="form-control" value="${cfg.velocidade || '47%'}"></div>
            </div>
        </div>
        <div class="dashboard-card" style="margin-bottom:1.2rem;">
            <h3 style="margin-bottom:1rem;"><i class="fas fa-map-marker-alt"></i> Bairros (faixa rolante)</h3>
            <div class="form-group"><label class="form-label">Separados por vírgula</label><input type="text" id="cfg-bairros" class="form-control" value="${cfg.bairros || 'Ipanema, Leblon, Barra da Tijuca, Recreio dos Bandeirantes, Barra Olímpica, Copacabana'}"></div>
        </div>
        <div class="dashboard-card" style="margin-bottom:1.5rem;">
            <h3 style="margin-bottom:1rem;"><i class="fas fa-quote-right"></i> Depoimentos</h3>
            <div id="depoimentos-list" style="display:flex;flex-direction:column;gap:.8rem;">
                ${(cfg.depoimentos || [{ texto: 'O Leandro não apenas vendeu nosso apartamento, ele realizou nosso sonho do primeiro lar.', autor: 'Carlos e Ana Lima', local: 'Ipanema' }, { texto: 'Profissional incrível! Conseguiu vender minha cobertura em apenas 15 dias pelo valor que eu queria.', autor: 'Roberto Fonseca', local: 'Barra da Tijuca' }]).map((d, i) => `
                <div style="display:grid;grid-template-columns:1fr 1fr 1fr auto;gap:.5rem;align-items:center;padding:.7rem;background:var(--bg-elevated);border-radius:var(--radius-sm);border:1px solid var(--border);" id="dep-${i}">
                    <input type="text" class="form-control dep-texto" placeholder="Depoimento" value="${d.texto || ''}">
                    <input type="text" class="form-control dep-autor" placeholder="Nome" value="${d.autor || ''}">
                    <input type="text" class="form-control dep-local" placeholder="Bairro" value="${d.local || ''}">
                    <button onclick="this.closest('[id^=dep-]').remove()" style="background:var(--red-soft);border:none;color:var(--red);width:32px;height:32px;border-radius:6px;cursor:pointer;"><i class="fas fa-times"></i></button>
                </div>`).join('')}
            </div>
            <button onclick="addDepoimento()" class="btn-secondary" style="margin-top:.8rem;"><i class="fas fa-plus"></i> Adicionar</button>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:.8rem;">
            <button onclick="loadSiteConfig()" class="btn-secondary"><i class="fas fa-undo"></i> Descartar</button>
            <button onclick="saveSiteConfig()" class="btn-primary"><i class="fas fa-save"></i> Salvar Configurações</button>
        </div>
    </div>`;
}

function addDepoimento() {
    const list = document.getElementById('depoimentos-list');
    const i = list.children.length;
    const div = document.createElement('div');
    div.id = 'dep-' + i;
    div.style.cssText = 'display:grid;grid-template-columns:1fr 1fr 1fr auto;gap:.5rem;align-items:center;padding:.7rem;background:var(--bg-elevated);border-radius:var(--radius-sm);border:1px solid var(--border);';
    div.innerHTML = `<input type="text" class="form-control dep-texto" placeholder="Depoimento"><input type="text" class="form-control dep-autor" placeholder="Nome"><input type="text" class="form-control dep-local" placeholder="Bairro"><button onclick="this.closest('[id^=dep-]').remove()" style="background:var(--red-soft);border:none;color:var(--red);width:32px;height:32px;border-radius:6px;cursor:pointer;"><i class="fas fa-times"></i></button>`;
    list.appendChild(div);
}

async function saveSiteConfig() {
    const depoimentos = Array.from(document.querySelectorAll('[id^=dep-]')).map(el => ({
        texto: el.querySelector('.dep-texto')?.value || '',
        autor: el.querySelector('.dep-autor')?.value || '',
        local: el.querySelector('.dep-local')?.value || '',
    })).filter(d => d.texto);
    const cfg = {
        nome: document.getElementById('cfg-nome')?.value || '',
        creci: document.getElementById('cfg-creci')?.value || '',
        whatsapp: document.getElementById('cfg-whatsapp')?.value || '',
        emailContato: document.getElementById('cfg-email')?.value || '',
        fotoPerfil: document.getElementById('cfg-foto')?.value || '',
        anosExperiencia: parseInt(document.getElementById('cfg-anos')?.value) || 6,
        imoveisNegociados: parseInt(document.getElementById('cfg-imoveis-neg')?.value) || 20,
        satisfacao: parseInt(document.getElementById('cfg-satisfacao')?.value) || 100,
        heroTitulo: document.getElementById('cfg-hero-titulo')?.value || '',
        heroDesc: document.getElementById('cfg-hero-desc')?.value || '',
        velocidade: document.getElementById('cfg-velocidade')?.value || '',
        bairros: document.getElementById('cfg-bairros')?.value || '',
        depoimentos,
        conteudoPublico: {
            fallbackExemplos: !!document.getElementById('cfg-public-fallback')?.checked,
            autoSeedExemplos: !!document.getElementById('cfg-auto-seed')?.checked,
        },
        urgencyBar: {
            ativo: !!document.getElementById('cfg-urg-ativo')?.checked,
            texto: (document.getElementById('cfg-urg-texto')?.value || '').trim(),
            bairro: (document.getElementById('cfg-urg-bairro')?.value || '').trim(),
            link: (document.getElementById('cfg-urg-link')?.value || '').trim(),
        },
        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
    };
    try { await db.collection('config').doc('site').set(cfg); showToast('✅ Configurações salvas!'); }
    catch (e) { showToast('Erro ao salvar', 'error'); }
}
// ========== BANNER PROMOCIONAL ==========
async function loadBannerConfig() {
    try {
        const doc = await db.collection('config').doc('banner').get();
        const cfg = doc.exists ? doc.data() : {};
        const el = (id) => document.getElementById(id);
        if (el('banner-ativo')) el('banner-ativo').checked = !!cfg.ativo;
        if (el('banner-imagem-url')) el('banner-imagem-url').value = cfg.imagemUrl || '';
        if (el('banner-titulo')) el('banner-titulo').value = cfg.titulo || '';
        if (el('banner-subtitulo')) el('banner-subtitulo').value = cfg.subtitulo || '';
        if (el('banner-btn-texto')) el('banner-btn-texto').value = cfg.btnTexto || '';
        if (el('banner-btn-link')) el('banner-btn-link').value = cfg.btnLink || '';
        if (el('banner-posicao')) el('banner-posicao').value = cfg.posicao || 'topo';
        updateBannerPreview();
    } catch (e) { console.error('loadBannerConfig:', e); }
}

async function saveBannerConfig() {
    try {
        const cfg = {
            ativo: !!document.getElementById('banner-ativo')?.checked,
            imagemUrl: (document.getElementById('banner-imagem-url')?.value || '').trim(),
            titulo: (document.getElementById('banner-titulo')?.value || '').trim(),
            subtitulo: (document.getElementById('banner-subtitulo')?.value || '').trim(),
            btnTexto: (document.getElementById('banner-btn-texto')?.value || '').trim(),
            btnLink: (document.getElementById('banner-btn-link')?.value || '').trim(),
            posicao: document.getElementById('banner-posicao')?.value || 'topo',
            updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        };
        await db.collection('config').doc('banner').set(cfg);
        showToast('✅ Banner salvo com sucesso!');
    } catch (e) {
        showToast('Erro ao salvar banner', 'error');
        console.error('saveBannerConfig:', e);
    }
}

/** Firebase Storage não está habilitado no projeto — banner usa apenas URL pública */
function bannerUploadHint() {
    showToast('Cole abaixo o link direto da imagem (jpg/png/webp) hospedada em um serviço público.', 'warning');
    const inp = document.getElementById('banner-imagem-url');
    if (inp) {
        inp.focus();
        inp.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
}

function updateBannerPreview() {
    const preview = document.getElementById('banner-preview');
    if (!preview) return;
    const img = (document.getElementById('banner-imagem-url')?.value || '').trim();
    const titulo = (document.getElementById('banner-titulo')?.value || '').trim();
    const sub = (document.getElementById('banner-subtitulo')?.value || '').trim();
    const btnTexto = (document.getElementById('banner-btn-texto')?.value || '').trim();
    if (!img && !titulo) {
        preview.innerHTML = '<div class="banner-preview-empty"><i class="fas fa-image"></i><span>Preencha os campos acima para ver o preview</span></div>';
        return;
    }
    preview.innerHTML = `
        <div class="banner-preview-card" style="background:${img ? `linear-gradient(135deg,rgba(10,15,30,.75),rgba(10,15,30,.5)),url('${img}') center/cover` : 'linear-gradient(135deg,#1a1f35,#0f1420)'};">
            <div class="banner-preview-content">
                ${titulo ? `<h2 style="font-size:1.4rem;font-weight:800;color:#fff;margin:0 0 .4rem;line-height:1.2;">${titulo}</h2>` : ''}
                ${sub ? `<p style="font-size:.88rem;color:rgba(255,255,255,.8);margin:0 0 .8rem;line-height:1.4;">${sub}</p>` : ''}
                ${btnTexto ? `<span style="display:inline-block;background:linear-gradient(135deg,var(--accent),#6366f1);color:#fff;padding:.5rem 1.2rem;border-radius:99px;font-size:.82rem;font-weight:700;">${btnTexto}</span>` : ''}
            </div>
        </div>
    `;
}

// ========================================================
//  MELHORIAS SSS — BACKUP, EXPORT E SEGURANÇA
// ========================================================

// ── EXPORTAR BACKUP JSON DOS IMÓVEIS ──
async function exportarBackupJSON() {
    if (!db) return;
    try {
        showToast('Gerando backup...', 'info');
        const [imSnap, lxSnap] = await Promise.all([
            db.collection('imoveis').get(),
            db.collection('lixeira').get()
        ]);
        const backup = {
            exportedAt: new Date().toISOString(),
            version: '1.0',
            imoveis: imSnap.docs.map(d => ({ id: d.id, ...d.data() })),
            lixeira: lxSnap.docs.map(d => ({ id: d.id, ...d.data() })),
            totalImoveis: imSnap.size,
            totalLixeira: lxSnap.size
        };
        const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `backup-imoveis-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        URL.revokeObjectURL(url);
        showToast(`✅ Backup exportado — ${imSnap.size} imóveis`);
    } catch (e) {
        showToast('Erro ao exportar backup', 'error');
    }
}

// ── EXPORTAR CSV DE VISITAS ──
async function exportarCSVVisitas() {
    if (!db) return;
    try {
        showToast('Gerando CSV...', 'info');
        const snap = await db.collection('visitas').orderBy('timestamp', 'desc').get();
        const rows = [['Data', 'Página', 'Família', 'Tipo', 'SO', 'Navegador', 'Device ID', 'User Agent']];
        snap.docs.forEach(d => {
            const v = d.data();
            const p = parseUA(v.userAgent || '');
            const fam = v.deviceFamily || inferDeviceFamily(v.userAgent || '');
            const cat = deviceCategoryFromVisit(v, p);
            const dtype = v.deviceType || (cat === 'mobile' ? 'Smartphone' : cat === 'tablet' ? 'Tablet' : 'Desktop');
            rows.push([
                v.date || '',
                v.page || '',
                fam,
                dtype,
                v.os || p.os || '',
                p.browser || '',
                v.deviceId || '',
                (v.userAgent || '').slice(0, 120)
            ]);
        });
        const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
        const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `visitas-${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        showToast(`✅ CSV exportado — ${snap.size} visitas`);
    } catch (e) {
        showToast('Erro ao exportar CSV', 'error');
    }
}

// ── EXPORTAR RELATÓRIO PDF (via print) ──
function exportarRelatorioPDF() {
    window.print();
}

// Expor globalmente
window.exportarBackupJSON = exportarBackupJSON;
window.exportarCSVVisitas = exportarCSVVisitas;
window.exportarRelatorioPDF = exportarRelatorioPDF;
window._dismissNotif = _dismissNotif;

// ══════════════════════════════════════════════════════════
//  AUTO-REFRESH VISITANTES (sem reload)
//  Listeners em tempo real para seções de visitas e perfil
// ══════════════════════════════════════════════════════════

let _visitasRTListener = null;
let _linksRTListener = null;
let _imoveisRTListener = null;
let _visitasRTData = [];
let _linksRTData = [];
let _imoveisViewsRTData = [];

function startVisitasRT() {
    if (_visitasRTListener) return;
    // Listener de visitas em tempo real
    _visitasRTListener = db.collection('visitas').orderBy('timestamp', 'desc').onSnapshot(snap => {
        _visitasRTData = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        const activeSection = document.querySelector('.admin-section.active')?.id;
        if (activeSection === 'section-visitas') {
            renderVisitasReport(_visitasRTData);
        }
        // Atualiza dashboard se ativo
        if (activeSection === 'section-dashboard') {
            const el = document.getElementById('dash-visitas-total');
            if (el) el.textContent = _visitasRTData.length;
            const uniq = new Set(_visitasRTData.map(v => v.deviceId)).size;
            const el2 = document.getElementById('dash-visitas-unique');
            if (el2) el2.textContent = uniq;
        }
    }, err => console.warn('visitasRT:', err));

    // Listener de links copiados em tempo real
    _linksRTListener = db.collection('links_copiados').orderBy('timestamp', 'desc').onSnapshot(snap => {
        const prev = _linksRTData.length;
        _linksRTData = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        // Notifica novos links (só após primeira carga)
        if (prev > 0 && _linksRTData.length > prev) {
            const novo = _linksRTData[0];
            showNotification(
                '🔗 Link copiado!',
                `"${novo.titulo || 'Imóvel'}" · ${novo.deviceId?.slice(0, 12) || ''}…`,
                'purple'
            );
        }
        // Atualiza dash
        const hoje = new Date().toISOString().slice(0, 10);
        const hojeCount = _linksRTData.filter(v => v.date === hoje).length;
        const elC = document.getElementById('dash-links-copiados');
        if (elC) elC.textContent = hojeCount;
        // Perfil
        const activeSection = document.querySelector('.admin-section.active')?.id;
        if (activeSection === 'section-perfil') loadPerfilVisitante();
    }, err => console.warn('linksRT:', err));

    // Views de imóveis em tempo real
    _imoveisRTListener = db.collection('visitas_imoveis').orderBy('timestamp', 'desc').onSnapshot(snap => {
        _imoveisViewsRTData = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        // Imóvel mais visto hoje
        const hoje = new Date().toISOString().slice(0, 10);
        const counts = {};
        _imoveisViewsRTData.forEach(v => {
            if (v.date === hoje) {
                if (!counts[v.imovelId]) counts[v.imovelId] = { titulo: v.titulo, bairro: v.bairro, count: 0 };
                counts[v.imovelId].count++;
            }
        });
        const top = Object.values(counts).sort((a, b) => b.count - a.count)[0];
        const elTop = document.getElementById('dash-imovel-top');
        if (elTop) {
            elTop.innerHTML = top
                ? `<strong>${top.titulo}</strong><span>${top.count} view${top.count > 1 ? 's' : ''} hoje</span>`
                : `<strong style="color:var(--text-muted)">Nenhum ainda</strong><span>hoje</span>`;
        }
    }, err => console.warn('imoveisViewsRT:', err));
}

function stopVisitasRT() {
    if (_visitasRTListener) { _visitasRTListener(); _visitasRTListener = null; }
    if (_linksRTListener) { _linksRTListener(); _linksRTListener = null; }
    if (_imoveisRTListener) { _imoveisRTListener(); _imoveisRTListener = null; }
}

// Inicia listeners RT após login
const _origSetupAuthListener = setupAuthListener;

// ══════════════════════════════════════════════════════════
//  SISTEMA DE LEADS / CONTATOS
//  Registra quando alguém abre WhatsApp ou envia contato
// ══════════════════════════════════════════════════════════

let _leadsListener = null;

function startLeadsListener() {
    if (_leadsListener) return;
    let _leadsInit = false;
    _leadsListener = db.collection('leads').orderBy('timestamp', 'desc').limit(1).onSnapshot(snap => {
        if (!_leadsInit) { _leadsInit = true; return; }
        snap.docChanges().forEach(change => {
            if (change.type === 'added') {
                const v = change.doc.data();
                showNotification(
                    '🔥 Novo lead!',
                    `${v.tipo || 'Contato'} — ${v.titulo || 'Imóvel'} · ${v.deviceId?.slice(0, 10) || ''}`,
                    'green'
                );
                updateLastRefreshIndicator();
                const active = document.querySelector('.admin-section.active')?.id;
                if (active === 'section-perfil') loadPerfilVisitante();
            }
        });
    }, err => console.warn('leadsRT:', err));
}

async function loadLeads() {
    if (!db) return;
    try {
        const snap = await db.collection('leads').orderBy('timestamp', 'desc').limit(100).get();
        return snap.docs.map(d => ({ id: d.id, ...d.data() }));
    } catch { return []; }
}

// ══════════════════════════════════════════════════════════
//  NOTIFICAÇÕES PUSH (Push API + Service Worker)
//  Solicita permissão e mostra push quando link é copiado
// ══════════════════════════════════════════════════════════

async function requestPushPermission() {
    if (!('Notification' in window)) {
        showToast('Seu navegador não suporta notificações push', 'warning');
        return;
    }
    if (Notification.permission === 'granted') {
        showToast('Notificações push já estão ativas! ✅', 'success');
        return;
    }
    if (Notification.permission === 'denied') {
        showToast('Notificações bloqueadas no navegador. Habilite nas configurações.', 'warning');
        return;
    }
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
        showToast('✅ Notificações push ativadas!');
        new Notification('LB Imóveis — Admin', {
            body: 'Você receberá alertas quando links forem copiados.',
            icon: '/favicon.ico',
        });
    } else {
        showToast('Permissão negada para notificações', 'warning');
    }
}

function sendPushNotification(title, body) {
    if (Notification.permission !== 'granted') return;
    new Notification(title, { body, icon: '/favicon.ico', badge: '/favicon.ico', tag: 'lb-admin-notif', renotify: true });
}

// Expor
window.requestPushPermission = requestPushPermission;
window.startVisitasRT = startVisitasRT;
window.stopVisitasRT = stopVisitasRT;

// ══════════════════════════════════════════════════════════
//  GRÁFICOS DE PERFORMANCE POR IMÓVEL
// ══════════════════════════════════════════════════════════

async function loadPerformanceImovel() {
    if (!db) return;
    const content = document.getElementById('perfil-content');
    if (!content) return;

    try {
        const [viewsSnap, linksSnap, imoveisSnap] = await Promise.all([
            db.collection('visitas_imoveis').get(),
            db.collection('links_copiados').get(),
            db.collection('imoveis').get(),
        ]);

        const imoveisCatalog = {};
        imoveisSnap.docs.forEach(d => { imoveisCatalog[d.id] = d.data(); });

        // Contagem por imóvel
        const perf = {};
        viewsSnap.docs.forEach(d => {
            const v = d.data();
            const k = v.imovelId || v.titulo;
            if (!perf[k]) perf[k] = { titulo: v.titulo || k, bairro: v.bairro || '', views: 0, links: 0 };
            perf[k].views++;
        });
        linksSnap.docs.forEach(d => {
            const v = d.data();
            const k = v.imovelId || v.titulo;
            if (!perf[k]) perf[k] = { titulo: v.titulo || k, bairro: v.bairro || '', views: 0, links: 0 };
            perf[k].links++;
        });

        const sorted = Object.values(perf).sort((a, b) => b.views - a.views).slice(0, 10);
        if (!sorted.length) return;

        // Injeta mini-gráfico de barras horizontais no topo do perfil
        const barHtml = sorted.map(im => {
            const maxV = sorted[0].views || 1;
            const pct = Math.round((im.views / maxV) * 100);
            const convRate = im.views ? Math.round((im.links / im.views) * 100) : 0;
            return `
            <div style="margin-bottom:.6rem;">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:.25rem;gap:.5rem;">
                    <span style="font-size:.78rem;color:var(--text-primary);font-weight:500;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${im.titulo}</span>
                    <div style="display:flex;gap:.5rem;flex-shrink:0;">
                        <span style="font-size:.72rem;background:var(--amber-soft);color:var(--amber);padding:.12rem .45rem;border-radius:99px;font-weight:700;">${im.views} views</span>
                        <span style="font-size:.72rem;background:var(--purple-soft);color:var(--purple);padding:.12rem .45rem;border-radius:99px;font-weight:700;">${im.links} links</span>
                        <span style="font-size:.72rem;background:var(--green-soft);color:var(--green);padding:.12rem .45rem;border-radius:99px;font-weight:700;">${convRate}% conv.</span>
                    </div>
                </div>
                <div style="height:5px;background:var(--bg-elevated);border-radius:99px;overflow:hidden;">
                    <div style="height:100%;width:${pct}%;background:linear-gradient(90deg,var(--accent),#6366f1);border-radius:99px;transition:width .6s cubic-bezier(.4,0,.2,1)"></div>
                </div>
            </div>`;
        }).join('');

        // Prepend ao content
        const perfCard = document.createElement('div');
        perfCard.className = 'dashboard-card';
        perfCard.style.marginBottom = '1.2rem';
        perfCard.innerHTML = `
            <h3 style="margin-bottom:1rem;display:flex;align-items:center;gap:.5rem;">
                <i class="fas fa-chart-bar" style="color:var(--amber)"></i>
                Performance por Imóvel <span style="font-size:.7rem;color:var(--text-muted);font-weight:400;margin-left:.3rem;">— views × links copiados × conversão</span>
            </h3>
            ${barHtml}`;
        content.prepend(perfCard);
    } catch (e) { console.error('loadPerformanceImovel:', e); }
}

// Expor
window.loadPerformanceImovel = loadPerformanceImovel;

// ══════════════════════════════════════════════════════════
//  LOGS DO ASSISTENTE VIRTUAL
// ══════════════════════════════════════════════════════════

let _chatLogsListener = null;

async function loadChatLogs() {
    if (!db) return;
    const loading = document.getElementById('chat-logs-loading');
    const content = document.getElementById('chat-logs-content');
    if (loading) loading.style.display = 'flex';
    if (content) content.style.display = 'none';

    try {
        const snap = await db.collection('chat_logs')
            .orderBy('timestamp', 'desc')
            .limit(300)
            .get();
        const logs = snap.docs.map(d => ({ id: d.id, ...d.data() }));

        if (loading) loading.style.display = 'none';
        if (content) { content.style.display = 'block'; renderChatLogs(logs); }

        // Badge — sessões distintas que abriram o chat hoje (evita contar eventos duplicados)
        const badge = document.getElementById('badge-chat-logs');
        const today = new Date().toISOString().slice(0, 10);
        const sessoesHoje = new Set(logs.filter(l => l.event === 'chat_aberto' && l.date === today).map(l => l.sessionId).filter(Boolean));
        const hojeAbertos = sessoesHoje.size;
        if (badge) { badge.textContent = hojeAbertos > 0 ? hojeAbertos : ''; badge.style.display = hojeAbertos > 0 ? '' : 'none'; }
    } catch (e) {
        if (loading) loading.style.display = 'none';
        if (content) { content.style.display = 'block'; content.innerHTML = '<div class="empty-state"><i class="fas fa-comments"></i><h3>Sem dados</h3><p>Nenhuma conversa registrada ainda.</p></div>'; }
    }
}

function renderChatLogs(logs) {
    const content = document.getElementById('chat-logs-content');
    if (!content) return;

    if (!logs.length) {
        content.innerHTML = '<div class="empty-state"><i class="fas fa-comments"></i><h3>Nenhuma conversa ainda</h3><p>Quando visitantes usarem o chat, os logs completos aparecerão aqui.</p></div>';
        return;
    }

    const today = new Date().toISOString().slice(0, 10);

    // Agrupa por sessão
    const sessions = {};
    logs.forEach(l => {
        if (!sessions[l.sessionId]) sessions[l.sessionId] = {
            sessionId: l.sessionId,
            deviceId: l.deviceId,
            nickName: l.nickName || 'Visitante', // <-- Novo
            displayLabel: l.displayLabel || '👤 Visitante', // <-- Novo
            date: l.date,
            ip: l.ip || '—',
            cidade: l.cidade || '—',
            regiao: l.regiao || '—',
            pais: l.pais || '—',
            isp: l.isp || '—',
            isProxy: l.isProxy || false,
            userAgent: l.userAgent || '—',
            events: [],
            hasWA: false,
            hasText: false,
            waMessages: [],
            typedTexts: [],
            botReplies: [],
        };
        sessions[l.sessionId].events.push(l);
        if (l.event === 'chat_whatsapp') {
            sessions[l.sessionId].hasWA = true;
            if (l.waText || l.msg) sessions[l.sessionId].waMessages.push(l.waText || l.msg);
        }
        if (l.event === 'chat_texto' && l.text) {
            sessions[l.sessionId].hasText = true;
            sessions[l.sessionId].typedTexts.push(l.text);
        }
        if ((l.botResponse || l.botMsg) && !sessions[l.sessionId].botReplies.includes(l.botResponse || l.botMsg)) {
            sessions[l.sessionId].botReplies.push((l.botResponse || l.botMsg).slice(0, 120));
        }
        // Atualiza NickName se encontrar um evento com ele (mais estável)
        if (l.nickName && l.nickName !== 'Visitante') {
            sessions[l.sessionId].nickName = l.nickName;
            sessions[l.sessionId].displayLabel = l.displayLabel;
        }

        // Pega IP/geo do primeiro evento que tiver
        if (l.ip && l.ip !== '—' && sessions[l.sessionId].ip === '—') {
            sessions[l.sessionId].ip = l.ip;
            sessions[l.sessionId].cidade = l.cidade || '—';
            sessions[l.sessionId].regiao = l.regiao || '—';
            sessions[l.sessionId].pais = l.pais || '—';
            sessions[l.sessionId].isp = l.isp || '—';
            sessions[l.sessionId].isProxy = l.isProxy || false;
        }
    });

    const sessionList = Object.values(sessions).sort((a, b) => {
        const aT = Math.max(...a.events.map(e => e.timestamp?.seconds || 0));
        const bT = Math.max(...b.events.map(e => e.timestamp?.seconds || 0));
        return bT - aT;
    });

    // KPIs
    const totalSessions = sessionList.length;
    const waSessions = sessionList.filter(s => s.hasWA).length;
    const textSessions = sessionList.filter(s => s.hasText).length;
    const hojeS = sessionList.filter(s => s.date === today).length;
    const convRate = totalSessions > 0 ? Math.round((waSessions / totalSessions) * 100) : 0;
    const proxySessions = sessionList.filter(s => s.isProxy).length;

    function escHtml(str) {
        return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function fmtTs(ts) {
        if (!ts) return '—';
        try {
            const d = ts.toDate ? ts.toDate() : new Date((ts.seconds || 0) * 1000);
            return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
        } catch { return '—'; }
    }

    function fmtHora(ts) {
        if (!ts) return '';
        try {
            const d = ts.toDate ? ts.toDate() : new Date((ts.seconds || 0) * 1000);
            return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        } catch { return ''; }
    }

    function intentBadge(intent) {
        if (!intent || intent === 'nenhuma') return '<span style="font-size:.65rem;color:var(--red);background:rgba(239,68,68,.1);padding:.1rem .45rem;border-radius:6px;">sem intenção</span>';
        if (intent.startsWith('flow:')) return `<span style="font-size:.65rem;color:var(--accent);background:var(--accent-soft);padding:.1rem .45rem;border-radius:6px;">${intent}</span>`;
        if (intent.includes('answerFn')) return `<span style="font-size:.65rem;color:var(--green);background:var(--green-soft);padding:.1rem .45rem;border-radius:6px;">resposta dinâmica</span>`;
        return `<span style="font-size:.65rem;color:var(--purple);background:var(--purple-soft);padding:.1rem .45rem;border-radius:6px;">${intent}</span>`;
    }

    function renderSession(s) {
        const evts = [...s.events].sort((a, b) => (a.timestamp?.seconds || 0) - (b.timestamp?.seconds || 0));
        const tsFirst = evts[0]?.timestamp;
        const tsLast = evts[evts.length - 1]?.timestamp;
        const duration = (tsFirst && tsLast)
            ? (() => { const diff = (tsLast.seconds || 0) - (tsFirst.seconds || 0); return diff < 60 ? diff + 's' : Math.round(diff / 60) + 'min'; })()
            : null;
        const borderColor = s.hasWA ? 'var(--green)' : s.hasText ? 'var(--accent)' : 'var(--border)';
        const isToday = s.date === today;

        const loc = [s.cidade, s.pais].filter(x => x && x !== '—').join(', ');

        // Timeline de eventos
        const timelineItems = evts.map(e => {
            const hora = e.horaStr || fmtTs(e.timestamp);
            const horaShort = e.hora || fmtHora(e.timestamp);

            if (e.event === 'chat_aberto') {
                return `<div style="display:flex;align-items:flex-start;gap:.5rem;padding:.4rem 0;border-bottom:1px solid rgba(255,255,255,.04);">
                    <div style="min-width:52px;font-size:.63rem;color:var(--text-muted);font-family:monospace;padding-top:.1rem;">${horaShort || '—'}</div>
                    <span style="font-size:.75rem;">🟢</span>
                    <div style="font-size:.75rem;color:var(--text-secondary);">Chat aberto na página <strong style="color:var(--text-primary);">${escHtml(e.page || '—')}</strong>
                        ${e.ip && e.ip !== '—' ? `<span style="color:var(--text-muted);font-family:monospace;"> · ${escHtml(e.ip)}</span>` : ''}
                    </div>
                </div>`;
            }

            if (e.event === 'chat_texto') {
                return `<div style="display:flex;align-items:flex-start;gap:.5rem;padding:.4rem 0;border-bottom:1px solid rgba(255,255,255,.04);">
                    <div style="min-width:52px;font-size:.63rem;color:var(--text-muted);font-family:monospace;padding-top:.1rem;">${horaShort || '—'}</div>
                    <span style="font-size:.75rem;margin-top:.1rem;">💬</span>
                    <div style="flex:1;min-width:0;">
                        <div style="display:flex;align-items:center;gap:.35rem;flex-wrap:wrap;margin-bottom:.2rem;">
                            <span style="font-size:.68rem;color:#93c5fd;font-weight:600;">Usuário</span>
                            ${intentBadge(e.intentDetected)}
                        </div>
                        <div style="background:rgba(59,130,246,.12);border:1px solid rgba(59,130,246,.2);border-radius:10px;border-bottom-left-radius:3px;padding:.4rem .75rem;font-size:.82rem;color:#e2e8f0;max-width:90%;word-break:break-word;">${escHtml(e.text || '')}</div>
                        ${(e.botResponse || e.botMsg) ? `<div style="margin-top:.3rem;display:flex;align-items:flex-start;gap:.35rem;">
                            <span style="font-size:.68rem;color:#34d399;font-weight:600;flex-shrink:0;">🤖 Bot:</span>
                            <span style="font-size:.72rem;color:rgba(226,232,240,.65);font-style:italic;word-break:break-word;">${escHtml((e.botResponse || e.botMsg || '').slice(0, 180))}${((e.botResponse || e.botMsg || '').length > 180 ? '…' : '')}</span>
                        </div>` : ''}
                    </div>
                </div>`;
            }

            if (e.event === 'chat_click') {
                return `<div style="display:flex;align-items:center;gap:.5rem;padding:.3rem 0;border-bottom:1px solid rgba(255,255,255,.04);">
                    <div style="min-width:52px;font-size:.63rem;color:var(--text-muted);font-family:monospace;">${horaShort || '—'}</div>
                    <span style="font-size:.75rem;">👆</span>
                    <span style="background:rgba(99,102,241,.12);color:#818cf8;padding:.15rem .55rem;border-radius:6px;font-size:.73rem;font-weight:600;">${escHtml(e.label || '—')}</span>
                    ${e.next ? `<span style="font-size:.7rem;color:var(--text-muted);">→ <span style="color:var(--text-secondary);">${escHtml(e.next)}</span></span>` : ''}
                    ${(e.botResponse) ? `<span style="font-size:.65rem;color:rgba(52,212,135,.6);">→ ${escHtml(e.botResponse.slice(0, 60))}</span>` : ''}
                </div>`;
            }

            if (e.event === 'chat_chip') {
                return `<div style="display:flex;align-items:center;gap:.5rem;padding:.3rem 0;border-bottom:1px solid rgba(255,255,255,.04);">
                    <div style="min-width:52px;font-size:.63rem;color:var(--text-muted);font-family:monospace;">${horaShort || '—'}</div>
                    <span style="font-size:.75rem;">⚡</span>
                    <span style="background:rgba(245,158,11,.1);color:var(--amber);padding:.15rem .55rem;border-radius:6px;font-size:.73rem;font-weight:600;">Atalho: ${escHtml(e.label || '—')}</span>
                </div>`;
            }

            if (e.event === 'chat_nav') {
                return `<div style="display:flex;align-items:flex-start;gap:.5rem;padding:.4rem 0;border-bottom:1px solid rgba(255,255,255,.04);">
                    <div style="min-width:52px;font-size:.63rem;color:var(--text-muted);font-family:monospace;padding-top:.1rem;">${horaShort || '—'}</div>
                    <span style="font-size:.75rem;margin-top:.1rem;">🤖</span>
                    <div style="flex:1;min-width:0;">
                        <div style="font-size:.68rem;color:#34d399;font-weight:600;margin-bottom:.2rem;">Bot respondeu · nó: <span style="font-family:monospace;color:var(--text-secondary);">${escHtml(e.node || '—')}</span></div>
                        ${(e.botMsg || e.botResponse) ? `<div style="background:rgba(52,152,219,.08);border:1px solid rgba(52,152,219,.12);border-radius:10px;border-bottom-right-radius:3px;padding:.4rem .75rem;font-size:.78rem;color:rgba(226,232,240,.7);max-width:90%;word-break:break-word;font-style:italic;">${escHtml((e.botMsg || e.botResponse || '').slice(0, 200))}${((e.botMsg || e.botResponse || '').length > 200 ? '…' : '')}</div>` : ''}
                    </div>
                </div>`;
            }

            if (e.event === 'chat_whatsapp') {
                return `<div style="display:flex;align-items:flex-start;gap:.5rem;padding:.4rem 0;border-bottom:1px solid rgba(255,255,255,.04);">
                    <div style="min-width:52px;font-size:.63rem;color:var(--text-muted);font-family:monospace;padding-top:.1rem;">${horaShort || '—'}</div>
                    <span style="font-size:.75rem;margin-top:.1rem;">📱</span>
                    <div style="flex:1;min-width:0;">
                        <div style="font-size:.72rem;color:var(--green);font-weight:700;margin-bottom:.2rem;">✅ CONVERTEU — Abriu WhatsApp</div>
                        ${(e.waText || e.msg) ? `<div style="background:rgba(37,211,102,.08);border:1px solid rgba(37,211,102,.2);border-radius:10px;padding:.4rem .75rem;font-size:.78rem;color:rgba(226,232,240,.8);max-width:90%;word-break:break-word;">${escHtml((e.waText || e.msg || '').slice(0, 200))}</div>` : ''}
                    </div>
                </div>`;
            }
            if (e.event === 'chat_identificacao') {
                return `<div style="display:flex;align-items:center;gap:.5rem;padding:.3rem 0;border-bottom:1px solid rgba(255,255,255,.04);">
                    <div style="min-width:52px;font-size:.63rem;color:var(--text-muted);font-family:monospace;">${horaShort || '—'}</div>
                    <span style="font-size:.75rem;">👤</span>
                    <span style="color:#fcd34d;font-size:.75rem;font-weight:700;">Usuário se identificou como: <span style="background:rgba(252,211,77,.1);padding:.1rem .4rem;border-radius:4px;">${escHtml(e.nick || '—')}</span></span>
                </div>`;
            }
            return '';
        }).filter(Boolean).join('');

        return `
        <div style="border:1px solid var(--border);border-left:3px solid ${borderColor};border-radius:var(--radius);background:${s.isProxy ? 'rgba(239,68,68,.03)' : 'var(--bg-elevated)'};overflow:hidden;margin-bottom:.8rem;">
            <!-- Cabeçalho da sessão -->
            <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:.5rem;padding:.85rem 1rem;border-bottom:1px solid rgba(255,255,255,.05);cursor:pointer;"
                 onclick="const det=this.nextElementSibling;det.style.display=det.style.display==='none'?'block':'none';this.querySelector('.lb-chev').style.transform=det.style.display==='none'?'':'rotate(180deg)'">
                <div style="display:flex;align-items:flex-start;gap:.65rem;flex-wrap:wrap;">
                    <div>
                        <!-- IP + GEO + NICK -->
                        <div style="display:flex;align-items:center;gap:.4rem;flex-wrap:wrap;margin-bottom:.2rem;">
                            <span style="background:linear-gradient(135deg,rgba(59,130,246,.2),rgba(37,99,235,.1));border:1px solid rgba(59,130,246,.2);padding:.15rem .6rem;border-radius:99px;font-size:.75rem;font-weight:800;color:#93c5fd;display:flex;align-items:center;gap:.3rem;">
                                ${s.displayLabel}
                            </span>
                            <span style="font-family:monospace;font-size:.72rem;font-weight:700;color:var(--text-muted);">${escHtml(s.ip)}</span>
                            ${loc ? `<span style="font-size:.7rem;color:var(--text-muted);">· ${escHtml(loc)}</span>` : ''}
                            ${s.isProxy ? '<span style="background:rgba(239,68,68,.2);color:var(--red);font-size:.62rem;padding:.1rem .45rem;border-radius:6px;font-weight:700;">⚠️ Proxy/VPN</span>' : ''}
                            ${isToday ? '<span style="background:rgba(52,212,135,.15);color:var(--green);font-size:.62rem;padding:.1rem .45rem;border-radius:6px;font-weight:700;">Hoje</span>' : ''}
                        </div>
                        <!-- Device + data -->
                        <div style="font-size:.7rem;color:var(--text-muted);display:flex;gap:.4rem;flex-wrap:wrap;">
                            <span style="font-family:monospace;">${(s.deviceId || '').slice(0, 22)}…</span>
                            <span>·</span>
                            <span>${fmtTs(evts[0]?.timestamp)}</span>
                            ${duration ? `<span>· ⏱ ${duration}</span>` : ''}
                            <span>· ${evts.length} evento${evts.length !== 1 ? 's' : ''}</span>
                        </div>
                    </div>
                </div>
                <div style="display:flex;align-items:center;gap:.35rem;flex-wrap:wrap;flex-shrink:0;">
                    ${s.hasWA ? '<span style="background:rgba(34,197,94,.15);color:var(--green);font-size:.67rem;padding:.15rem .55rem;border-radius:99px;font-weight:700;"><i class="fab fa-whatsapp"></i> Converteu</span>' : ''}
                    ${s.hasText ? `<span style="background:rgba(59,130,246,.12);color:#93c5fd;font-size:.67rem;padding:.15rem .55rem;border-radius:99px;font-weight:600;">💬 ${s.typedTexts.length} msg${s.typedTexts.length !== 1 ? 's' : ''}</span>` : ''}
                    ${s.isp && s.isp !== '—' ? `<span style="font-size:.63rem;color:var(--text-muted);">${escHtml(s.isp.slice(0, 30))}</span>` : ''}
                    <i class="fas fa-chevron-down lb-chev" style="color:var(--text-muted);font-size:.65rem;transition:transform .2s;"></i>
                </div>
            </div>
 
            <!-- Detalhe da sessão (colapsável) -->
            <div style="display:none;">
                <!-- Meta da sessão -->
                <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:.4rem;padding:.6rem 1rem;background:rgba(0,0,0,.15);border-bottom:1px solid rgba(255,255,255,.04);">
                    <div style="font-size:.68rem;">
                        <span style="color:var(--text-muted);display:block;font-weight:600;text-transform:uppercase;letter-spacing:.05em;margin-bottom:.15rem;">IP</span>
                        <span style="color:var(--text-primary);font-family:monospace;">${escHtml(s.ip)}
                            ${s.ip && s.ip !== '—' ? `<a href="https://ipinfo.io/${s.ip}" target="_blank" style="color:var(--accent);margin-left:.3rem;font-size:.6rem;"><i class="fas fa-external-link-alt"></i></a>` : ''}
                        </span>
                    </div>
                    <div style="font-size:.68rem;">
                        <span style="color:var(--text-muted);display:block;font-weight:600;text-transform:uppercase;letter-spacing:.05em;margin-bottom:.15rem;">Localização</span>
                        <span style="color:var(--text-primary);">${escHtml([s.cidade, s.regiao, s.pais].filter(x => x && x !== '—').join(', ')) || '—'}</span>
                    </div>
                    <div style="font-size:.68rem;">
                        <span style="color:var(--text-muted);display:block;font-weight:600;text-transform:uppercase;letter-spacing:.05em;margin-bottom:.15rem;">ISP</span>
                        <span style="color:var(--text-primary);">${escHtml(s.isp || '—')}</span>
                    </div>
                    <div style="font-size:.68rem;">
                        <span style="color:var(--text-muted);display:block;font-weight:600;text-transform:uppercase;letter-spacing:.05em;margin-bottom:.15rem;">Proxy/VPN</span>
                        <span style="color:${s.isProxy ? 'var(--red)' : 'var(--green)'};">${s.isProxy ? '🔴 SIM' : '✅ Não detectado'}</span>
                    </div>
                    <div style="font-size:.68rem;">
                        <span style="color:var(--text-muted);display:block;font-weight:600;text-transform:uppercase;letter-spacing:.05em;margin-bottom:.15rem;">Msgs digitadas</span>
                        <span style="color:var(--text-primary);">${s.typedTexts.length}</span>
                    </div>
                    <div style="font-size:.68rem;">
                        <span style="color:var(--text-muted);display:block;font-weight:600;text-transform:uppercase;letter-spacing:.05em;margin-bottom:.15rem;">Converteu WA</span>
                        <span style="color:${s.hasWA ? 'var(--green)' : 'var(--text-muted)'};">${s.hasWA ? '✅ Sim' : '✖ Não'}</span>
                    </div>
                    <div style="font-size:.68rem;">
                        <span style="color:var(--text-muted);display:block;font-weight:600;text-transform:uppercase;letter-spacing:.05em;margin-bottom:.15rem;">Duração</span>
                        <span style="color:var(--text-primary);">${duration || '—'}</span>
                    </div>
                    <div style="font-size:.68rem;">
                        <span style="color:var(--text-muted);display:block;font-weight:600;text-transform:uppercase;letter-spacing:.05em;margin-bottom:.15rem;">Início</span>
                        <span style="color:var(--text-primary);">${fmtTs(evts[0]?.timestamp)}</span>
                    </div>
                </div>
 
                ${s.typedTexts.length ? `
                <!-- O que o usuário perguntou -->
                <div style="padding:.55rem 1rem;background:rgba(59,130,246,.04);border-bottom:1px solid rgba(255,255,255,.04);">
                    <div style="font-size:.65rem;color:var(--text-muted);font-weight:700;text-transform:uppercase;letter-spacing:.05em;margin-bottom:.35rem;">💬 Perguntas do usuário</div>
                    ${s.typedTexts.map(t => `<div style="font-size:.78rem;color:#e2e8f0;background:rgba(59,130,246,.1);border:1px solid rgba(59,130,246,.15);border-radius:8px;padding:.3rem .65rem;margin-bottom:.3rem;word-break:break-word;">"${escHtml(t.slice(0, 200))}"</div>`).join('')}
                </div>` : ''}
 
                ${s.waMessages.length ? `
                <!-- Mensagens enviadas ao WA -->
                <div style="padding:.55rem 1rem;background:rgba(37,211,102,.04);border-bottom:1px solid rgba(255,255,255,.04);">
                    <div style="font-size:.65rem;color:var(--green);font-weight:700;text-transform:uppercase;letter-spacing:.05em;margin-bottom:.35rem;">📱 Mensagens enviadas ao WhatsApp</div>
                    ${s.waMessages.map(m => `<div style="font-size:.78rem;color:#e2e8f0;background:rgba(37,211,102,.08);border:1px solid rgba(37,211,102,.15);border-radius:8px;padding:.3rem .65rem;margin-bottom:.3rem;word-break:break-word;">${escHtml(m.slice(0, 300))}</div>`).join('')}
                </div>` : ''}
 
                <!-- Timeline completa com horários -->
                <div style="padding:.6rem 1rem 1rem;">
                    <div style="font-size:.65rem;color:var(--text-muted);font-weight:700;text-transform:uppercase;letter-spacing:.05em;margin-bottom:.5rem;">📋 Timeline completa</div>
                    <div style="font-family:monospace;font-size:.63rem;color:var(--text-muted);margin-bottom:.5rem;display:flex;gap:1rem;">
                        <span style="min-width:52px;">Hora</span>
                        <span>Evento</span>
                    </div>
                    ${timelineItems || '<span style="color:var(--text-muted);font-size:.78rem;">Nenhum evento detalhado</span>'}
                </div>
 
                <!-- UA -->
                <details style="padding:0 1rem .65rem;">
                    <summary style="font-size:.68rem;color:var(--text-muted);cursor:pointer;user-select:none;padding:.3rem 0;">▶ User Agent completo</summary>
                    <div style="margin-top:.3rem;font-size:.65rem;color:var(--text-muted);word-break:break-all;font-family:monospace;background:var(--bg-elevated);padding:.4rem .6rem;border-radius:4px;border:1px solid var(--border);">${escHtml(s.userAgent || '—')}</div>
                </details>
            </div>
        </div>`;
    }

    content.innerHTML = `
    <div class="stats-grid" style="margin-bottom:1.5rem;">
        <div class="stat-card"><div class="stat-icon purple"><i class="fas fa-comments"></i></div><div class="stat-info"><span class="stat-value">${totalSessions}</span><span class="stat-label">Conversas Totais</span></div></div>
        <div class="stat-card"><div class="stat-icon green"><i class="fas fa-calendar-day"></i></div><div class="stat-info"><span class="stat-value">${hojeS}</span><span class="stat-label">Hoje</span></div></div>
        <div class="stat-card"><div class="stat-icon blue"><i class="fas fa-keyboard"></i></div><div class="stat-info"><span class="stat-value">${textSessions}</span><span class="stat-label">Digitaram algo</span></div></div>
        <div class="stat-card"><div class="stat-icon amber"><i class="fab fa-whatsapp"></i></div><div class="stat-info"><span class="stat-value">${waSessions}</span><span class="stat-label">Foram ao WhatsApp</span></div></div>
        <div class="stat-card"><div class="stat-icon" style="background:var(--green-soft);color:var(--green);"><i class="fas fa-chart-line"></i></div><div class="stat-info"><span class="stat-value">${convRate}%</span><span class="stat-label">Taxa de Conversão</span></div></div>
        ${proxySessions > 0 ? `<div class="stat-card"><div class="stat-icon" style="background:var(--red-soft);color:var(--red);"><i class="fas fa-user-secret"></i></div><div class="stat-info"><span class="stat-value" style="color:var(--red);">${proxySessions}</span><span class="stat-label">Proxy/VPN detectados</span></div></div>` : ''}
    </div>
 
    <!-- Legenda de ícones -->
    <div style="display:flex;gap:.4rem;flex-wrap:wrap;align-items:center;padding:.55rem .9rem;background:var(--bg-elevated);border-radius:var(--radius-sm);border:1px solid var(--border);margin-bottom:1.2rem;font-size:.67rem;color:var(--text-muted);">
        <strong style="color:var(--text-secondary);">LEGENDA:</strong>
        🟢 Abriu chat &nbsp;|&nbsp; 💬 Texto digitado &nbsp;|&nbsp; 🤖 Resposta do bot &nbsp;|&nbsp; 👆 Clicou opção &nbsp;|&nbsp; ⚡ Usou atalho &nbsp;|&nbsp; 📱 Abriu WhatsApp &nbsp;|&nbsp; <strong>Hora</strong> = coluna da esquerda (HH:MM:SS)
    </div>
 
    <!-- Ações -->
    <div style="display:flex;justify-content:flex-end;gap:.6rem;flex-wrap:wrap;margin-bottom:1rem;">
        <button onclick="loadChatLogs()" class="btn-secondary"><i class="fas fa-sync-alt"></i> Atualizar</button>
        <button onclick="_exportarChatLogs()" class="btn-secondary"><i class="fas fa-file-csv" style="color:var(--green)"></i> Exportar CSV</button>
        <button onclick="_limparChatLogs()" class="btn-danger" style="opacity:.75;"><i class="fas fa-broom"></i> Limpar logs</button>
    </div>
 
    <!-- Lista de sessões -->
    <div class="dashboard-card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem;flex-wrap:wrap;gap:.5rem;">
            <h3><i class="fas fa-list-ul"></i> Histórico de Conversas <span style="font-size:.72rem;color:var(--text-muted);font-weight:400;">(clique para expandir)</span></h3>
            <span style="font-size:.75rem;color:var(--text-muted);">${sessionList.length} sessões${sessionList.length > 50 ? ' · mostrando 50' : ''}</span>
        </div>
        ${sessionList.slice(0, 50).map(renderSession).join('')}
        ${sessionList.length > 50 ? `<div style="text-align:center;padding:.8rem;color:var(--text-muted);font-size:.8rem;">… e mais ${sessionList.length - 50} conversas</div>` : ''}
    </div>`;
}

// Exportar CSV dos chat logs
async function _exportarChatLogs() {
    if (!db) return;
    try {
        showToast('Gerando CSV...', 'info');
        const snap = await db.collection('chat_logs').orderBy('timestamp', 'desc').limit(500).get();
        const rows = [['Data', 'Hora', 'Sessão', 'DeviceID', 'IP', 'Cidade', 'País', 'ISP', 'Proxy', 'Evento', 'Texto/Label', 'Intenção', 'Bot Respondeu', 'Página']];
        snap.docs.forEach(d => {
            const v = d.data();
            rows.push([
                v.date || '',
                v.horaStr || v.hora || '',
                (v.sessionId || '').slice(-12),
                (v.deviceId || '').slice(0, 20),
                v.ip || '',
                v.cidade || '',
                v.pais || '',
                v.isp || '',
                v.isProxy ? 'Sim' : 'Não',
                v.event || '',
                (v.text || v.label || v.waText || v.msg || '').slice(0, 120),
                v.intentDetected || '',
                (v.botResponse || v.botMsg || '').slice(0, 120),
                v.page || '',
            ]);
        });
        const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
        const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `chat-logs-${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        showToast(`✅ CSV exportado — ${snap.size} eventos`);
    } catch (e) { showToast('Erro ao exportar', 'error'); }
}

async function _limparChatLogs() {
    if (!confirm('Limpar TODOS os logs de chat? Esta ação não pode ser desfeita.')) return;
    try {
        const snap = await db.collection('chat_logs').get();
        const batch = db.batch();
        snap.docs.forEach(d => batch.delete(d.ref));
        await batch.commit();
        showToast('Logs apagados.');
        loadChatLogs();
    } catch (e) { showToast('Erro ao limpar', 'error'); }
}

window._exportarChatLogs = _exportarChatLogs;
window._limparChatLogs = _limparChatLogs;
window.loadChatLogs = loadChatLogs;

// ── Real-time badge para novos chats ──
function startChatLogsListener() {
    if (!db) return;
    let _chatInit = false;
    db.collection('chat_logs')
        .orderBy('timestamp', 'desc')
        .limit(3)
        .onSnapshot(snap => {
            if (!_chatInit) { _chatInit = true; return; }
            snap.docChanges().forEach(change => {
                if (change.type === 'added') {
                    const data = change.doc.data();
                    if (data.event === 'chat_aberto') {
                        showNotification('💬 Chat aberto!', 'Um visitante iniciou uma conversa', 'purple');
                        const badge = document.getElementById('badge-chat-logs');
                        if (badge) {
                            const cur = parseInt(badge.textContent || '0') + 1;
                            badge.textContent = cur;
                            badge.style.display = '';
                        }
                    }
                }
            });
        }, err => console.warn('chatLogsRT:', err));
}

window.loadChatLogs = loadChatLogs;

// ===================== CRM / LEADS =====================
let leadsListener = null;

const LEAD_STATUS_LABELS = {
    novo: '🔵 Novos Contatos',
    atendimento: '🟡 Em Atendimento',
    visita: '🟣 Visita Agendada',
    ganho: '🟢 Venda Fechada',
};
const LEAD_ALL_STATUS = ['novo', 'atendimento', 'visita', 'ganho'];

// Injeta estilos do Kanban uma vez
(function injectKanbanStyles() {
    if (document.getElementById('_lb-crm-styles')) return;
    const s = document.createElement('style');
    s.id = '_lb-crm-styles';
    s.textContent = `
    /* ── Select de status no card ── */
    .kanban-status-select {
        width: 100%;
        margin-top: .6rem;
        padding: .38rem .6rem;
        background: var(--bg-elevated, #1c2029);
        border: 1px solid var(--border, rgba(255,255,255,.08));
        border-radius: 8px;
        color: var(--text-primary, #f1f5f9);
        font-size: .78rem;
        font-family: var(--font-ui, 'DM Sans', sans-serif);
        cursor: pointer;
        transition: border-color .2s;
        appearance: auto;
    }
    .kanban-status-select:focus {
        outline: none;
        border-color: var(--accent, #3b82f6);
    }
    .kanban-status-select option { background: #161921; }

    /* ── Visual feedback ao arrastar ── */
    .kanban-card.dragging {
        opacity: .45;
        transform: scale(.97);
        box-shadow: 0 4px 20px rgba(0,0,0,.5);
    }
    .kanban-body.drag-over {
        background: rgba(59,130,246,.07);
        border: 1.5px dashed rgba(59,130,246,.4);
        border-radius: 10px;
        transition: background .15s, border .15s;
    }

    /* ── Botão de excluir lead ── */
    .btn-delete-lead {
        margin-top: .5rem;
        width: 100%;
        background: rgba(239,68,68,.08);
        border: 1px solid rgba(239,68,68,.2);
        color: var(--red, #ef4444);
        padding: .35rem;
        border-radius: 6px;
        font-size: .72rem;
        cursor: pointer;
        font-family: inherit;
        transition: background .2s;
        display: flex; align-items: center; justify-content: center; gap: .3rem;
    }
    .btn-delete-lead:hover { background: rgba(239,68,68,.18); }

    /* ── Campo de pesquisa de leads ── */
    .crm-toolbar {
        display: flex; gap: .7rem; flex-wrap: wrap; align-items: center;
        margin-bottom: 1.1rem;
    }
    .crm-search {
        flex: 1; min-width: 180px; max-width: 320px;
        padding: .55rem .9rem .55rem 2.2rem;
        background: var(--bg-card); border: 1px solid var(--border);
        border-radius: var(--radius-sm); color: var(--text-primary);
        font-size: .85rem; font-family: var(--font-ui); outline: none;
        transition: border-color .2s;
        position: relative;
    }
    .crm-search:focus { border-color: var(--accent); }
    .crm-search-wrap { position: relative; flex: 1; min-width: 180px; max-width: 320px; }
    .crm-search-wrap i { position: absolute; left: .75rem; top: 50%; transform: translateY(-50%); color: var(--text-muted); font-size: .8rem; pointer-events: none; }
    `;
    document.head.appendChild(s);
})();

function moverLead(leadId, novoStatus) {
    if (!db || !leadId || !novoStatus) return;
    db.collection('leads').doc(leadId).update({
        status: novoStatus,
        updatedAt: new Date().toISOString(),
    }).then(() => {
        showToast('✅ Lead movido para ' + (LEAD_STATUS_LABELS[novoStatus] || novoStatus));
    }).catch(e => {
        console.error('moverLead:', e);
        showToast('Erro ao mover lead', 'error');
    });
}

function excluirLead(leadId, nome) {
    if (!db || !leadId) return;
    if (!confirm(`Excluir o lead de "${nome || 'este contato'}"? Esta ação não pode ser desfeita.`)) return;
    db.collection('leads').doc(leadId).delete()
        .then(() => showToast('Lead excluído.'))
        .catch(() => showToast('Erro ao excluir lead', 'error'));
}

function carregarLeads() {
    if (!db) return;

    // Injeta toolbar de busca acima do kanban (uma vez)
    const crmSection = document.getElementById('section-crm');
    if (crmSection && !crmSection.querySelector('.crm-toolbar')) {
        const toolbar = document.createElement('div');
        toolbar.className = 'crm-toolbar';
        toolbar.innerHTML = `
            <div class="crm-search-wrap">
                <i class="fas fa-search"></i>
                <input type="text" id="crm-search-input" class="crm-search" placeholder="Buscar por nome, WhatsApp…">
            </div>
            <button class="btn-secondary" onclick="carregarLeads()" style="font-size:.82rem;padding:.5rem .9rem;">
                <i class="fas fa-sync-alt"></i> Atualizar
            </button>
        `;
        const kanban = crmSection.querySelector('.kanban-board');
        if (kanban) crmSection.insertBefore(toolbar, kanban);

        // Filtro de busca: re-renderiza com filtro aplicado
        document.getElementById('crm-search-input')?.addEventListener('input', () => {
            const q = (document.getElementById('crm-search-input')?.value || '').toLowerCase().trim();
            document.querySelectorAll('.kanban-card').forEach(card => {
                const nome = (card.querySelector('.kanban-card-title')?.textContent || '').toLowerCase();
                const info = (card.querySelector('.kanban-card-info')?.textContent || '').toLowerCase();
                card.style.display = (!q || nome.includes(q) || info.includes(q)) ? '' : 'none';
            });
        });
    }

    // Cancela listener anterior
    if (leadsListener) { leadsListener(); leadsListener = null; }

    leadsListener = db.collection('leads')
        .orderBy('timestamp', 'desc')
        .onSnapshot(snap => {
            const leads = snap.docs.map(d => ({ id: d.id, ...d.data() }));

            // Limpa colunas
            LEAD_ALL_STATUS.forEach(s => {
                const el = document.getElementById('col-' + s);
                if (el) el.innerHTML = '';
            });

            let totalNovos = 0;

            leads.forEach(lead => {
                const status = lead.status || 'novo';
                const col = document.getElementById('col-' + status);
                if (!col) return; // status desconhecido, ignora

                const card = document.createElement('div');
                card.className = 'kanban-card';
                card.draggable = true;
                card.dataset.id = lead.id;

                // ── HTML do card ──
                card.innerHTML = `
                    <div class="kanban-card-title">${escHtml(lead.nome || 'Sem Nome')}</div>
                    <div class="kanban-card-info">
                        <i class="fab fa-whatsapp" style="color:#25d366;"></i>
                        ${escHtml(lead.whatsapp || '---')}
                    </div>
                    ${lead.regiao_buscada ? `<div class="kanban-card-info"><i class="fas fa-map-marker-alt"></i> ${escHtml(lead.regiao_buscada)}</div>` : ''}
                    ${lead.quartos_buscados ? `<div class="kanban-card-info"><i class="fas fa-bed"></i> ${escHtml(String(lead.quartos_buscados))} quartos</div>` : ''}
                    ${lead.tipo_buscado ? `<div class="kanban-card-info" style="font-size:.73rem;color:var(--text-muted);"><i class="fas fa-home"></i> ${escHtml(lead.tipo_buscado)}</div>` : ''}
                    ${lead.faixa_preco ? `<div class="kanban-card-info" style="font-size:.73rem;color:var(--text-muted);"><i class="fas fa-tag"></i> ${escHtml(lead.faixa_preco)}</div>` : ''}
                    ${lead.origem ? `<span class="kanban-card-tag">${escHtml(lead.origem)}</span>` : ''}

                    <select class="kanban-status-select" title="Mover lead para outra etapa" data-lead-id="${lead.id}">
                        ${LEAD_ALL_STATUS.map(s =>
                            `<option value="${s}"${s === status ? ' selected' : ''}>${LEAD_STATUS_LABELS[s]}</option>`
                        ).join('')}
                    </select>

                    <a href="https://wa.me/${escHtml((lead.whatsapp || '').replace(/\D/g, ''))}?text=${encodeURIComponent('Olá ' + (lead.nome || '') + '! Vi seu interesse em imóveis. Posso ajudar?')}"
                       target="_blank" rel="noopener" class="btn-whatsapp-lead">
                        <i class="fab fa-whatsapp"></i> Chamar no WhatsApp
                    </a>
                    <button class="btn-delete-lead" data-lead-id="${lead.id}" data-lead-nome="${escHtml(lead.nome || '')}">
                        <i class="fas fa-trash"></i> Excluir lead
                    </button>
                `;

                // ── Listener do select (funciona em todos os dispositivos) ──
                const sel = card.querySelector('.kanban-status-select');
                sel.addEventListener('change', function (e) {
                    e.stopPropagation();
                    const novoStatus = this.value;
                    if (novoStatus !== status) moverLead(lead.id, novoStatus);
                });

                // ── Listener do botão excluir ──
                card.querySelector('.btn-delete-lead').addEventListener('click', function (e) {
                    e.stopPropagation();
                    excluirLead(lead.id, lead.nome);
                });

                // ── Drag & Drop (desktop) ──
                card.addEventListener('dragstart', e => {
                    e.dataTransfer.setData('text/plain', lead.id);
                    e.dataTransfer.effectAllowed = 'move';
                    // Usa rAF para não bloquear o browser durante o start
                    requestAnimationFrame(() => card.classList.add('dragging'));
                });
                card.addEventListener('dragend', () => {
                    card.classList.remove('dragging');
                    // Remove highlight de todas as colunas
                    document.querySelectorAll('.kanban-body').forEach(b => b.classList.remove('drag-over'));
                });
                // Permite receber drop sobre o próprio card (propaga para a coluna)
                card.addEventListener('dragover', e => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                });

                col.appendChild(card);
                if (status === 'novo') totalNovos++;
            });

            // Atualiza contadores
            LEAD_ALL_STATUS.forEach(s => {
                const col = document.getElementById('col-' + s);
                const count = document.getElementById('count-' + s);
                if (col && count) count.textContent = col.children.length;
            });

            // Atualiza badge e Central de Ações do Dashboard
            window._leadsDataCache = leads;
            renderDashboardHotLeads(leads);
            const badge = document.getElementById('badge-leads');
            if (badge) {
                badge.style.display = totalNovos > 0 ? 'inline-block' : 'none';
                badge.textContent = totalNovos;
            }

        }, err => {
            console.error('Erro ao buscar leads:', err);
            showToast('Erro ao carregar leads', 'error');
        });
}

function allowDrop(ev) {
    ev.preventDefault();
    ev.dataTransfer.dropEffect = 'move';
    // Destaca visualmente a coluna que está recebendo o drag
    const body = ev.currentTarget;
    if (body && body.classList.contains('kanban-body')) {
        document.querySelectorAll('.kanban-body').forEach(b => b.classList.remove('drag-over'));
        body.classList.add('drag-over');
    }
}

function dropLead(ev) {
    ev.preventDefault();
    ev.stopPropagation();

    // Remove highlight de todas as colunas
    document.querySelectorAll('.kanban-body').forEach(b => b.classList.remove('drag-over'));

    const id = ev.dataTransfer.getData('text/plain');
    if (!id) return;

    // Sobe pela árvore até encontrar .kanban-column que tem data-status
    const kanbanColumn = ev.currentTarget.closest?.('.kanban-column')
        || ev.currentTarget.parentElement;

    const statusCol = kanbanColumn?.dataset?.status;
    if (!statusCol) return;

    moverLead(id, statusCol);
}

window.carregarLeads = carregarLeads;
window.allowDrop = allowDrop;
window.dropLead = dropLead;
window.moverLead = moverLead;
window.excluirLead = excluirLead;

// ============================================================
//  QUICK SEARCH — Busca rápida inteligente no painel admin
// ============================================================
(function initQuickSearch() {
    const QS_SECTIONS = [
        { section: 'dashboard', icon: 'fa-chart-pie', color: 'blue', title: 'Dashboard', desc: 'Visão geral, estatísticas e gráficos', keywords: ['dashboard', 'painel', 'inicio', 'home', 'resumo', 'visao geral', 'overview', 'estatisticas'] },
        { section: 'imoveis', icon: 'fa-building', color: 'blue', title: 'Gerenciar Imóveis', desc: 'Listar, editar e buscar imóveis cadastrados', keywords: ['imoveis', 'imovel', 'apartamento', 'casa', 'cobertura', 'terreno', 'propriedade', 'catalogo', 'listagem', 'gerenciar'] },
        { section: 'adicionar', icon: 'fa-plus-circle', color: 'green', title: 'Adicionar Imóvel', desc: 'Cadastrar novo imóvel no sistema', keywords: ['adicionar', 'novo', 'criar', 'cadastrar', 'novo imovel', 'incluir'] },
        { section: 'lixeira', icon: 'fa-trash-alt', color: 'red', title: 'Lixeira', desc: 'Imóveis removidos — restaurar ou excluir', keywords: ['lixeira', 'excluidos', 'removidos', 'apagados', 'trash', 'restaurar', 'deletados'] },
        { section: 'crm', icon: 'fa-bullseye', color: 'green', title: 'CRM / Leads', desc: 'Gestão de leads e funil de vendas (Kanban)', keywords: ['crm', 'leads', 'lead', 'contatos', 'funil', 'kanban', 'vendas', 'clientes', 'prospects', 'interessados', 'whatsapp'] },
        { section: 'analytics', icon: 'fa-chart-bar', color: 'purple', title: 'Analytics', desc: 'Análises detalhadas de preços, áreas e bairros', keywords: ['analytics', 'analise', 'analises', 'graficos', 'dados', 'metricas', 'relatorio', 'relatorios', 'insights'] },
        { section: 'visitas', icon: 'fa-eye', color: 'blue', title: 'Visitas ao Site', desc: 'Relatório de visitas, páginas e dispositivos', keywords: ['visitas', 'visitantes', 'trafego', 'acessos', 'pageviews', 'visualizacoes', 'site'] },
        { section: 'perfil', icon: 'fa-users', color: 'green', title: 'Perfil de Visitante', desc: 'Comportamento e perfil dos visitantes', keywords: ['perfil', 'visitante', 'comportamento', 'demografia', 'usuario', 'usuarios', 'publico'] },
        { section: 'chat-logs', icon: 'fa-comments', color: 'purple', title: 'Chat do Assistente', desc: 'Logs de conversas do assistente virtual', keywords: ['chat', 'assistente', 'conversas', 'logs', 'mensagens', 'bot', 'atendimento'] },
        { section: 'seguranca', icon: 'fa-shield-alt', color: 'red', title: 'Segurança', desc: 'Histórico de logins e alertas de segurança', keywords: ['seguranca', 'logins', 'login', 'historico', 'acesso', 'alertas', 'vpn', 'proxy', 'ip', 'sessao', 'sessoes'] },
        { section: 'site', icon: 'fa-sliders-h', color: 'blue', title: 'Config. do Site', desc: 'Configurações do site público', keywords: ['configuracoes', 'config', 'site', 'ajustes', 'preferencias', 'personalizar'] },
        { section: 'banner', icon: 'fa-image', color: 'amber', title: 'Banner Promo', desc: 'Gerenciar banner promocional da home', keywords: ['banner', 'promo', 'promocional', 'propaganda', 'anuncio', 'anuncios', 'marketing', 'oferta'] },
        { section: 'saude', icon: 'fa-heartbeat', color: 'red', title: 'Saúde do Sistema', desc: 'Status do Firestore, erros e diagnósticos', keywords: ['saude', 'sistema', 'firestore', 'status', 'erros', 'bugs', 'diagnostico', 'health', 'servidor'] },
        { section: 'configuracoes', icon: 'fa-cog', color: 'blue', title: 'Configurações', desc: 'Preferências gerais do painel', keywords: ['configuracoes', 'preferencias', 'opcoes', 'settings', 'geral'] },
    ];

    function normalize(s) {
        return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    }

    function search(query) {
        const q = normalize(query);
        if (!q) return [];
        const words = q.split(/\s+/).filter(w => w.length > 0);
        const results = [];

        // 1. Imóveis reais cadastrados
        (typeof imoveisData !== 'undefined' ? imoveisData : []).forEach(imo => {
            const hay = normalize([imo.titulo, imo.bairro, imo.tipo, imo.legenda, ...(Array.isArray(imo.selos) ? imo.selos : [])].join(' '));
            if (words.every(w => hay.includes(w))) {
                const preco = window.LBHelpers ? window.LBHelpers.formatPropertyPrice(imo).display : '';
                results.push({
                    group: 'Imóveis',
                    kind: 'imovel',
                    id: imo.id,
                    icon: 'fa-building',
                    color: 'amber',
                    title: imo.titulo || 'Imóvel sem título',
                    desc: `${imo.bairro || 'RJ'}${preco ? ' · ' + preco : ''}`,
                    score: 120,
                });
            }
        });

        // 2. Leads reais do CRM
        (window._leadsDataCache || []).forEach(lead => {
            const hay = normalize([lead.nome, lead.whatsapp, lead.regiao_buscada, lead.descricao_livre].join(' '));
            if (words.every(w => hay.includes(w))) {
                results.push({
                    group: 'Leads (CRM)',
                    kind: 'lead',
                    id: lead.id,
                    icon: 'fa-user-tie',
                    color: 'green',
                    title: lead.nome || 'Lead sem nome',
                    desc: `${lead.whatsapp || 'Sem WhatsApp'}${lead.regiao_buscada ? ' · ' + lead.regiao_buscada : ''}`,
                    score: 110,
                });
            }
        });

        // 3. Seções do painel
        QS_SECTIONS.forEach(s => {
            let score = 0;
            const allText = normalize([s.title, s.desc, ...s.keywords].join(' '));
            words.forEach(w => {
                if (s.keywords.some(k => k === w)) score += 100;
                else if (s.keywords.some(k => k.startsWith(w))) score += 70;
                else if (s.keywords.some(k => k.includes(w))) score += 50;
                else if (allText.includes(w)) score += 30;
            });
            if (score > 0) results.push({ ...s, group: 'Seções', kind: 'section', score });
        });

        return results.sort((a, b) => b.score - a.score).slice(0, 10);
    }

    function renderResults(results) {
        const container = document.getElementById('qs-results');
        if (!container) return;
        if (!results.length) {
            container.innerHTML = '<div class="qs-no-results"><i class="fas fa-search" style="opacity:.4;margin-right:.4rem;"></i>Nenhum imóvel, lead ou seção encontrado</div>';
            container.style.display = 'block';
            return;
        }
        let lastGroup = '';
        container.innerHTML = results.map((r, i) => {
            const groupHead = r.group !== lastGroup ? `<div class="qs-group-label">${escHtml(r.group)}</div>` : '';
            lastGroup = r.group;
            return `${groupHead}<div class="qs-result-item${i === 0 ? ' qs-active' : ''}" data-kind="${r.kind}" data-section="${r.section || ''}" data-id="${escHtml(r.id || '')}" data-idx="${i}">
                <div class="qs-result-icon ${r.color}"><i class="fas ${r.icon}"></i></div>
                <div class="qs-result-text">
                    <div class="qs-result-title">${escHtml(r.title)}</div>
                    <div class="qs-result-desc">${escHtml(r.desc)}</div>
                </div>
                <span class="qs-result-kbd">${r.kind === 'imovel' ? 'Editar ↵' : (r.kind === 'lead' ? 'CRM ↵' : 'Abrir ↵')}</span>
            </div>`;
        }).join('');
        container.style.display = 'block';

        container.querySelectorAll('.qs-result-item').forEach(item => {
            item.addEventListener('click', () => {
                const kind = item.dataset.kind;
                if (kind === 'imovel' && item.dataset.id) {
                    if (typeof editImovel === 'function') editImovel(item.dataset.id);
                } else if (kind === 'lead') {
                    if (typeof showSection === 'function') showSection('crm');
                } else {
                    const sec = item.dataset.section;
                    if (sec === 'adicionar') { if (typeof novoImovel === 'function') novoImovel(); }
                    else if (typeof showSection === 'function') showSection(sec);
                }
                closeSearch();
            });
        });
    }

    function closeSearch() {
        const container = document.getElementById('qs-results');
        const input = document.getElementById('qs-input');
        if (container) container.style.display = 'none';
        if (input) { input.value = ''; input.blur(); }
        _activeIdx = 0;
    }

    let _activeIdx = 0;

    function moveActive(delta) {
        const items = document.querySelectorAll('.qs-result-item');
        if (!items.length) return;
        items[_activeIdx]?.classList.remove('qs-active');
        _activeIdx = Math.max(0, Math.min(items.length - 1, _activeIdx + delta));
        items[_activeIdx]?.classList.add('qs-active');
        items[_activeIdx]?.scrollIntoView({ block: 'nearest' });
    }

    function selectActive() {
        const items = document.querySelectorAll('.qs-result-item');
        if (items[_activeIdx]) items[_activeIdx].click();
    }

    // Wait for DOM
    function bind() {
        const input = document.getElementById('qs-input');
        if (!input) { setTimeout(bind, 500); return; }

        input.addEventListener('input', () => {
            _activeIdx = 0;
            const q = input.value.trim();
            if (!q) { document.getElementById('qs-results').style.display = 'none'; return; }
            renderResults(search(q));
        });

        input.addEventListener('keydown', (e) => {
            const resultsVisible = document.getElementById('qs-results')?.style.display !== 'none';
            if (e.key === 'ArrowDown' && resultsVisible) { e.preventDefault(); moveActive(1); }
            else if (e.key === 'ArrowUp' && resultsVisible) { e.preventDefault(); moveActive(-1); }
            else if (e.key === 'Enter' && resultsVisible) { e.preventDefault(); selectActive(); }
            else if (e.key === 'Escape') { closeSearch(); }
        });

        // Ctrl+K shortcut
        document.addEventListener('keydown', (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
                e.preventDefault();
                const panel = document.getElementById('admin-panel');
                if (panel && panel.style.display !== 'none') {
                    input.focus();
                    input.select();
                }
            }
        });

        // Click outside to close
        document.addEventListener('click', (e) => {
            const qs = document.getElementById('admin-quick-search');
            if (qs && !qs.contains(e.target)) closeSearch();
        });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
    else bind();
})();