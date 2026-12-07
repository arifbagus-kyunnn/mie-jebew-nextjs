"use client";
import { useState, useEffect, useCallback } from 'react';

const AUTH_STORAGE_KEY = 'mieJebewKurirAuth';

const STATUS_BADGE = {
    DIPROSES: { label: '🍳 SEDANG DIMASAK', cls: 'bg-gray-200 text-gray-700' },
    DIKEMAS: { label: '📦 SIAP DIAMBIL', cls: 'bg-green-300 text-bvblack' },
    DIKIRIM: { label: '🛵 SEDANG DIKIRIM', cls: 'bg-blue-500 text-white' },
    SELESAI: { label: '✅ SELESAI', cls: 'bg-bvblack text-bvyellow' }
};

const normalizeStatusKirim = (raw) => {
    const val = String(raw || 'DIPROSES').trim().toUpperCase();
    return STATUS_BADGE[val] ? val : 'DIPROSES';
};

export default function KurirDashboard() {
    // State Autentikasi
    const [token, setToken] = useState('');
    const [currentUser, setCurrentUser] = useState(null);
    const [isLoggedIn, setIsLoggedIn] = useState(false);

    // State Form Login & Lupa Sandi
    const [authMode, setAuthMode] = useState('login'); // 'login' | 'forgot-email' | 'forgot-otp'
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [resetEmail, setResetEmail] = useState('');
    const [resetOtp, setResetOtp] = useState('');
    const [resetNewPass, setResetNewPass] = useState('');
    const [resetConfirmPass, setResetConfirmPass] = useState('');
    const [authError, setAuthError] = useState('');
    const [authInfo, setAuthInfo] = useState('');
    const [isAuthLoading, setIsAuthLoading] = useState(false);

    // State Modal Ganti Sandi
    const [showPasswordModal, setShowPasswordModal] = useState(false);
    const [cpForm, setCpForm] = useState({ oldPassword: '', newPassword: '', confirmPassword: '' });
    const [cpStatus, setCpStatus] = useState({ error: '', success: '' });
    const [isChangingPass, setIsChangingPass] = useState(false);

    // State Data, Filter & Aksi
    const [pesananData, setPesananData] = useState([]);
    const [loadingData, setLoadingData] = useState(false);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [fetchError, setFetchError] = useState('');
    const [tabStatus, setTabStatus] = useState('aktif');
    const [filterKloter, setFilterKloter] = useState('Semua');
    const [updatingOrderId, setUpdatingOrderId] = useState(null);

    const formatWA = (nomor) => {
        if (!nomor) return '';
        const no = String(nomor).replace(/\D/g, '');
        if (!no) return '';
        if (no.startsWith('0')) return '62' + no.substring(1);
        if (no.startsWith('8')) return '62' + no;
        return no;
    };

    const parseAlamatMaps = (rawAlamat) => {
        const teks = String(rawAlamat || '').trim();
        const mapsRegex = /(https?:\/\/(?:www\.)?(?:google\.com\/maps|maps\.google\.com|maps\.app\.goo\.gl)\S+)/i;
        const match = teks.match(mapsRegex);

        if (match) {
            const mapsUrl = match[1].replace(/[.,;)]+$/, '');
            const alamatBersih = teks
                .replace(/\n?\s*📍\s*Maps:\s*https?:\/\/\S+/gi, '')
                .replace(mapsRegex, '')
                .trim();

            return {
                alamatTampil: alamatBersih || 'Gunakan titik GPS pada tombol Buka Maps',
                mapsUrl,
                hasGps: true
            };
        }

        return {
            alamatTampil: teks || '-',
            mapsUrl: teks
                ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(teks)}`
                : '',
            hasGps: false
        };
    };

    const forceLogout = useCallback((pesan = '') => {
        sessionStorage.removeItem(AUTH_STORAGE_KEY);
        setToken('');
        setCurrentUser(null);
        setIsLoggedIn(false);
        setPesananData([]);
        setShowPasswordModal(false);
        setAuthMode('login');
        if (pesan) setAuthError(pesan);
    }, []);

    // === FETCH DATA ===
    const fetchPesanan = useCallback(async (activeToken, { silent = false } = {}) => {
        const usedToken = activeToken ?? token;
        if (!usedToken) return;

        if (silent) setIsRefreshing(true);
        else setLoadingData(true);

        try {
            const res = await fetch(`/api/gas?action=getPesananKurir&token=${encodeURIComponent(usedToken)}`);
            const data = await res.json();

            if (data.unauthorized) {
                forceLogout('Sesi Anda telah berakhir. Silakan login kembali.');
                return;
            }

            if (data.result === 'success' && Array.isArray(data.data)) {
                setPesananData([...data.data].reverse());
                setFetchError('');
            } else {
                setFetchError(data.message || 'Gagal memuat daftar pengiriman.');
            }
        } catch {
            setFetchError('Koneksi bermasalah. Coba tekan Refresh lagi.');
        } finally {
            setLoadingData(false);
            setIsRefreshing(false);
        }
    }, [token, forceLogout]);

    // Pulihkan sesi kurir dari sessionStorage
    useEffect(() => {
        try {
            const saved = JSON.parse(sessionStorage.getItem(AUTH_STORAGE_KEY) || 'null');
            if (saved && saved.token && saved.user) {
                setToken(saved.token);
                setCurrentUser(saved.user);
                setIsLoggedIn(true);
                fetchPesanan(saved.token);
            }
        } catch {
            sessionStorage.removeItem(AUTH_STORAGE_KEY);
        }
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    // Auto-polling 30 detik
    useEffect(() => {
        if (!isLoggedIn || !token) return;
        const poller = setInterval(() => {
            fetchPesanan(token, { silent: true });
        }, 30000);
        return () => clearInterval(poller);
    }, [isLoggedIn, token, fetchPesanan]);

    // === HANDLER AUTENTIKASI ===
    const handleLogin = async (e) => {
        e.preventDefault();
        setIsAuthLoading(true);
        setAuthError('');
        setAuthInfo('');
        try {
            const res = await fetch('/api/gas', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'login',
                    username: username.trim(),
                    password,
                    role: 'KURIR'
                })
            });
            const data = await res.json();

            if (data.result === 'success' && data.token) {
                setToken(data.token);
                setCurrentUser(data.user);
                setIsLoggedIn(true);
                setPassword('');
                sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify({ token: data.token, user: data.user }));
                fetchPesanan(data.token);
            } else {
                setAuthError(data.message || 'Username atau kata sandi salah!');
            }
        } catch {
            setAuthError('Gagal menghubungi server!');
        } finally {
            setIsAuthLoading(false);
        }
    };

    const handleRequestReset = async (e) => {
        e.preventDefault();
        setIsAuthLoading(true);
        setAuthError('');
        setAuthInfo('');
        try {
            const res = await fetch('/api/gas', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'requestResetPassword',
                    email: resetEmail.trim(),
                    role: 'KURIR'
                })
            });
            const data = await res.json();
            if (data.result === 'success') {
                setAuthInfo(data.message || 'Kode OTP dikirim ke email Anda.');
                setAuthMode('forgot-otp');
            } else {
                setAuthError(data.message || 'Gagal mengirim OTP.');
            }
        } catch {
            setAuthError('Koneksi gagal saat meminta OTP.');
        } finally {
            setIsAuthLoading(false);
        }
    };

    const handleConfirmReset = async (e) => {
        e.preventDefault();
        setAuthError('');
        setAuthInfo('');
        if (resetNewPass.length < 6) {
            setAuthError('Kata sandi baru minimal 6 karakter.');
            return;
        }
        if (resetNewPass !== resetConfirmPass) {
            setAuthError('Konfirmasi kata sandi tidak cocok.');
            return;
        }

        setIsAuthLoading(true);
        try {
            const res = await fetch('/api/gas', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'confirmResetPassword',
                    email: resetEmail.trim(),
                    otp: resetOtp.trim(),
                    newPassword: resetNewPass,
                    role: 'KURIR'
                })
            });
            const data = await res.json();
            if (data.result === 'success') {
                setAuthInfo('Kata sandi berhasil direset! Silakan login dengan sandi baru.');
                setResetOtp('');
                setResetNewPass('');
                setResetConfirmPass('');
                setAuthMode('login');
            } else {
                setAuthError(data.message || 'Gagal mereset kata sandi.');
            }
        } catch {
            setAuthError('Koneksi gagal saat verifikasi OTP.');
        } finally {
            setIsAuthLoading(false);
        }
    };

    const handleChangePassword = async (e) => {
        e.preventDefault();
        setCpStatus({ error: '', success: '' });
        if (cpForm.newPassword.length < 6) {
            setCpStatus({ error: 'Kata sandi baru minimal 6 karakter.', success: '' });
            return;
        }
        if (cpForm.newPassword !== cpForm.confirmPassword) {
            setCpStatus({ error: 'Konfirmasi kata sandi tidak cocok.', success: '' });
            return;
        }

        setIsChangingPass(true);
        try {
            const res = await fetch('/api/gas', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'changePassword',
                    token,
                    oldPassword: cpForm.oldPassword,
                    newPassword: cpForm.newPassword
                })
            });
            const data = await res.json();
            if (data.unauthorized) {
                forceLogout('Sesi berakhir. Silakan login kembali.');
                return;
            }
            if (data.result === 'success') {
                if (data.token) {
                    setToken(data.token);
                    sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify({ token: data.token, user: currentUser }));
                }
                setCpForm({ oldPassword: '', newPassword: '', confirmPassword: '' });
                setCpStatus({ error: '', success: 'Kata sandi berhasil diperbarui!' });
            } else {
                setCpStatus({ error: data.message || 'Gagal mengganti kata sandi.', success: '' });
            }
        } catch {
            setCpStatus({ error: 'Koneksi gagal.', success: '' });
        } finally {
            setIsChangingPass(false);
        }
    };

    const handleLogout = async () => {
        if (!confirm('Yakin keluar dari Area Kurir?')) return;
        try {
            await fetch('/api/gas', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'logout', token })
            });
        } catch {}
        forceLogout('');
    };

    // === UPDATE STATUS PENGIRIMAN ===
    const handleUpdateKirim = async (orderId, statusPengiriman) => {
        const pesanKonfirmasi = statusPengiriman === 'DIKIRIM'
            ? `Ambil dan mulai kirim pesanan ${orderId}?`
            : `Tandai pesanan ${orderId} sudah SAMPAI ke pembeli?`;
        if (!confirm(pesanKonfirmasi)) return;

        setUpdatingOrderId(orderId);
        try {
            const res = await fetch('/api/gas', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'updateStatusPengiriman', orderId, statusPengiriman, token })
            });
            const data = await res.json();
            if (data.unauthorized) {
                forceLogout('Sesi berakhir. Silakan login kembali.');
                return;
            }
            if (data.result === 'success') {
                await fetchPesanan(token, { silent: true });
            } else {
                alert(data.message || 'Gagal memperbarui status.');
            }
        } catch {
            alert('Koneksi gagal. Coba lagi.');
        } finally {
            setUpdatingOrderId(null);
        }
    };

    // === FILTER & GROUPING ===
    const pesananAktif = pesananData.filter(item => normalizeStatusKirim(item.StatusPengiriman) !== 'SELESAI');
    const pesananSelesai = pesananData.filter(item => normalizeStatusKirim(item.StatusPengiriman) === 'SELESAI');
    const sumberTab = tabStatus === 'aktif' ? pesananAktif : pesananSelesai;

    const pesananTerfilter = filterKloter === 'Semua'
        ? sumberTab
        : sumberTab.filter(item => String(item.Kloter || '').toLowerCase() === filterKloter.toLowerCase());

    const groupedByDate = pesananTerfilter.reduce((acc, row) => {
        const dateObj = new Date(row.Timestamp);
        const validDate = !Number.isNaN(dateObj.getTime());
        const tglKey = validDate
            ? dateObj.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
            : 'Tanggal Tidak Diketahui';
        const jam = validDate
            ? `${dateObj.getHours().toString().padStart(2, '0')}:${dateObj.getMinutes().toString().padStart(2, '0')}`
            : '';

        if (!acc[tglKey]) acc[tglKey] = [];
        acc[tglKey].push({ ...row, jam });
        return acc;
    }, {});

    // === RENDER LAYAR LOGIN & LUPA SANDI ===
    if (!isLoggedIn) {
        return (
            <div className="flex min-h-screen w-full items-center justify-center p-4 bg-bvcream">
                <div className="bg-white border-4 border-bvblack shadow-brutal-lg p-8 md:p-10 w-full max-w-sm text-center">
                    <div className="text-6xl mb-3">🛵</div>
                    <h1 className="text-4xl font-display text-bvblack mb-2 uppercase">KURIR AREA</h1>
                    <p className="font-bold text-gray-500 mb-6 uppercase text-xs">
                        {authMode === 'login' && 'MASUK DENGAN AKUN KURIR'}
                        {authMode === 'forgot-email' && 'LUPA KATA SANDI • KIRIM OTP'}
                        {authMode === 'forgot-otp' && 'VERIFIKASI OTP & SANDI BARU'}
                    </p>

                    {authInfo && (
                        <div className="bg-green-200 border-2 border-bvblack p-3 mb-4 text-xs font-bold uppercase text-bvblack">
                            ✓ {authInfo}
                        </div>
                    )}
                    {authError && (
                        <div className="bg-bvred text-white border-2 border-bvblack p-3 mb-4 text-xs font-bold uppercase">
                            ⚠️ {authError}
                        </div>
                    )}

                    {authMode === 'login' && (
                        <form onSubmit={handleLogin} className="space-y-4">
                            <input
                                type="text"
                                required
                                value={username}
                                onChange={e => setUsername(e.target.value)}
                                placeholder="USERNAME / EMAIL"
                                className="w-full border-4 border-bvblack p-3.5 text-sm font-bold focus:outline-none bg-bvcream focus:bg-white shadow-[4px_4px_0_0_#111]"
                            />
                            <input
                                type="password"
                                required
                                value={password}
                                onChange={e => setPassword(e.target.value)}
                                placeholder="KATA SANDI"
                                className="w-full border-4 border-bvblack p-3.5 text-sm font-bold focus:outline-none bg-bvcream focus:bg-white shadow-[4px_4px_0_0_#111]"
                            />
                            <button
                                type="submit"
                                disabled={isAuthLoading}
                                className="bg-bvblack text-white border-4 border-bvblack p-4 font-display text-xl w-full uppercase shadow-[4px_4px_0_0_#111] hover:bg-bvred hover:translate-x-1 hover:translate-y-1 transition-all disabled:opacity-50"
                            >
                                {isAuthLoading ? 'MEMERIKSA...' : 'MASUK'}
                            </button>
                            <button
                                type="button"
                                onClick={() => { setAuthMode('forgot-email'); setAuthError(''); setAuthInfo(''); }}
                                className="text-xs font-bold uppercase underline hover:text-bvred pt-1"
                            >
                                Lupa Kata Sandi?
                            </button>
                        </form>
                    )}

                    {authMode === 'forgot-email' && (
                        <form onSubmit={handleRequestReset} className="space-y-4">
                            <input
                                type="email"
                                required
                                value={resetEmail}
                                onChange={e => setResetEmail(e.target.value)}
                                placeholder="EMAIL KURIR TERDAFTAR"
                                className="w-full border-4 border-bvblack p-3.5 text-sm font-bold focus:outline-none bg-bvcream focus:bg-white shadow-[4px_4px_0_0_#111]"
                            />
                            <button
                                type="submit"
                                disabled={isAuthLoading}
                                className="bg-bvyellow text-bvblack border-4 border-bvblack p-3.5 font-display text-base w-full uppercase shadow-[4px_4px_0_0_#111] hover:bg-bvblack hover:text-white transition-all disabled:opacity-50"
                            >
                                {isAuthLoading ? 'MENGIRIM OTP...' : 'KIRIM KODE OTP KE EMAIL'}
                            </button>
                            <button
                                type="button"
                                onClick={() => { setAuthMode('login'); setAuthError(''); setAuthInfo(''); }}
                                className="text-xs font-bold uppercase underline hover:text-bvred"
                            >
                                ← Kembali ke Login
                            </button>
                        </form>
                    )}

                    {authMode === 'forgot-otp' && (
                        <form onSubmit={handleConfirmReset} className="space-y-3">
                            <input
                                type="text"
                                required
                                value={resetOtp}
                                onChange={e => setResetOtp(e.target.value)}
                                placeholder="KODE OTP 6 DIGIT"
                                className="w-full border-4 border-bvblack p-3 text-center tracking-widest text-base font-bold focus:outline-none bg-bvcream focus:bg-white"
                            />
                            <input
                                type="password"
                                required
                                minLength={6}
                                value={resetNewPass}
                                onChange={e => setResetNewPass(e.target.value)}
                                placeholder="KATA SANDI BARU (MIN 6 KARAKTER)"
                                className="w-full border-4 border-bvblack p-3 text-sm font-bold focus:outline-none bg-bvcream focus:bg-white"
                            />
                            <input
                                type="password"
                                required
                                minLength={6}
                                value={resetConfirmPass}
                                onChange={e => setResetConfirmPass(e.target.value)}
                                placeholder="ULANGI KATA SANDI BARU"
                                className="w-full border-4 border-bvblack p-3 text-sm font-bold focus:outline-none bg-bvcream focus:bg-white"
                            />
                            <button
                                type="submit"
                                disabled={isAuthLoading}
                                className="bg-bvred text-white border-4 border-bvblack p-3.5 font-display text-base w-full uppercase shadow-[4px_4px_0_0_#111] hover:bg-bvblack transition-all disabled:opacity-50"
                            >
                                {isAuthLoading ? 'MENYIMPAN...' : 'RESET KATA SANDI'}
                            </button>
                            <button
                                type="button"
                                onClick={() => { setAuthMode('login'); setAuthError(''); setAuthInfo(''); }}
                                className="text-xs font-bold uppercase underline hover:text-bvred"
                            >
                                ← Kembali ke Login
                            </button>
                        </form>
                    )}
                </div>
            </div>
        );
    }

    // === RENDER DASHBOARD KURIR ===
    return (
        <div className="min-h-screen bg-bvcream font-body text-bvblack p-4 md:p-8">
            <div className="max-w-4xl mx-auto">

                {/* Header Kurir */}
                <header className="bg-bvyellow border-4 border-bvblack shadow-brutal p-6 mb-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                    <div>
                        <h1 className="text-3xl font-display uppercase">🛵 LIST PENGIRIMAN</h1>
                        <p className="text-sm font-bold mt-1 uppercase">
                            Kurir: {currentUser?.username || 'Kurir'} • Auto-Sync 30 Detik
                        </p>
                    </div>
                    <div className="flex flex-wrap gap-2 shrink-0">
                        <button
                            type="button"
                            disabled={loadingData || isRefreshing}
                            onClick={() => fetchPesanan(token, { silent: pesananData.length > 0 })}
                            className="bg-white border-4 border-bvblack px-4 py-2.5 text-sm font-display uppercase shadow-[3px_3px_0_0_#111] hover:bg-bvblack hover:text-white transition-colors disabled:opacity-50"
                        >
                            {loadingData || isRefreshing ? '⏳...' : '🔄 REFRESH'}
                        </button>
                        <button
                            type="button"
                            onClick={() => { setCpStatus({ error: '', success: '' }); setShowPasswordModal(true); }}
                            className="bg-bvcream border-4 border-bvblack px-3 py-2.5 text-xs font-display uppercase shadow-[3px_3px_0_0_#111] hover:bg-bvblack hover:text-white transition-colors"
                        >
                            🔑 SANDI
                        </button>
                        <button
                            type="button"
                            onClick={handleLogout}
                            className="bg-bvred text-white border-4 border-bvblack px-3 py-2.5 text-xs font-display uppercase shadow-[3px_3px_0_0_#111] hover:bg-bvblack transition-colors"
                        >
                            🚪 KELUAR
                        </button>
                    </div>
                </header>

                {/* Tab Tugas Aktif vs Riwayat Selesai */}
                <div className="grid grid-cols-2 gap-3 mb-4">
                    <button
                        type="button"
                        onClick={() => setTabStatus('aktif')}
                        className={`py-3 px-4 border-4 border-bvblack font-display text-sm sm:text-base uppercase shadow-[3px_3px_0_0_#111] transition-colors ${
                            tabStatus === 'aktif' ? 'bg-bvblack text-bvyellow' : 'bg-white text-bvblack hover:bg-bvyellow'
                        }`}
                    >
                        🛵 TUGAS AKTIF ({pesananAktif.length})
                    </button>
                    <button
                        type="button"
                        onClick={() => setTabStatus('selesai')}
                        className={`py-3 px-4 border-4 border-bvblack font-display text-sm sm:text-base uppercase shadow-[3px_3px_0_0_#111] transition-colors ${
                            tabStatus === 'selesai' ? 'bg-bvblack text-bvyellow' : 'bg-white text-bvblack hover:bg-bvyellow'
                        }`}
                    >
                        ✅ RIWAYAT SELESAI ({pesananSelesai.length})
                    </button>
                </div>

                {/* Filter Kloter */}
                <div className="flex flex-wrap gap-2 mb-8">
                    {['Semua', 'Siang', 'Sore', 'Malam'].map((kloterOpt) => (
                        <button
                            key={kloterOpt}
                            type="button"
                            onClick={() => setFilterKloter(kloterOpt)}
                            className={`px-4 py-2 border-4 border-bvblack font-display text-sm uppercase shadow-[3px_3px_0_0_#111] transition-colors ${
                                filterKloter === kloterOpt
                                    ? 'bg-bvred text-white'
                                    : 'bg-white text-bvblack hover:bg-bvyellow'
                            }`}
                        >
                            {kloterOpt === 'Semua' ? `SEMUA (${sumberTab.length})` : `KLOTER ${kloterOpt}`}
                        </button>
                    ))}
                </div>

                {/* Error Banner */}
                {fetchError && (
                    <div className="bg-bvred text-white border-4 border-bvblack p-4 mb-6 font-bold uppercase shadow-brutal">
                        ⚠️ {fetchError}
                    </div>
                )}

                {/* List Pengiriman Terkelompok */}
                <div className="space-y-10">
                    {loadingData ? (
                        <div className="text-center py-10 font-display text-xl uppercase animate-pulse">
                            Memuat daftar tugas...
                        </div>
                    ) : pesananTerfilter.length === 0 ? (
                        <div className="bg-white border-4 border-bvblack p-10 text-center font-display text-2xl uppercase shadow-brutal">
                            {tabStatus === 'aktif'
                                ? `🎉 Tidak ada tugas aktif${filterKloter !== 'Semua' ? ` di Kloter ${filterKloter}` : ''}.`
                                : `Belum ada pesanan selesai${filterKloter !== 'Semua' ? ` di Kloter ${filterKloter}` : ''}.`}
                        </div>
                    ) : (
                        Object.entries(groupedByDate).map(([tgl, pesananHarian]) => (
                            <div key={tgl} className="relative">
                                <div className="inline-block bg-bvblack text-white font-display text-xl md:text-2xl uppercase px-6 py-3 border-4 border-bvblack shadow-[4px_4px_0_0_#FF2A2A] mb-6 transform -rotate-1">
                                    📅 {tgl} ({pesananHarian.length})
                                </div>

                                <div className="space-y-6">
                                    {pesananHarian.map((item, i) => {
                                        const { alamatTampil, mapsUrl, hasGps } = parseAlamatMaps(item.Alamat);
                                        const waNumber = formatWA(item.NoHp);
                                        const statusKirim = normalizeStatusKirim(item.StatusPengiriman);
                                        const badge = STATUS_BADGE[statusKirim];
                                        const idLabel = item.OrderID ? ` *${item.OrderID}*` : '';

                                        const waText = statusKirim === 'DIKIRIM'
                                            ? `Halo *${item.NamaPemesan}*, saya kurir Mie Jebew. Pesanan${idLabel} (Kloter ${item.Kloter}) sedang dalam perjalanan ke alamat tujuan. Tolong pastikan titik maps sesuai dan standby ya! 🛵💨`
                                            : statusKirim === 'SELESAI'
                                                ? `Halo *${item.NamaPemesan}*, pesanan Mie Jebew${idLabel} sudah diantar ya. Terima kasih sudah memesan! 🔥`
                                                : `Halo *${item.NamaPemesan}*, saya kurir Mie Jebew. Pesanan${idLabel} (Kloter ${item.Kloter}) akan segera saya antar ke alamat tujuan. Mohon standby ya! 🛵`;

                                        return (
                                            <div
                                                key={item.OrderID || `${item.Timestamp}-${i}`}
                                                className={`bg-white border-4 border-bvblack shadow-brutal p-6 flex flex-col md:flex-row justify-between items-start md:items-center gap-6 ${
                                                    statusKirim === 'SELESAI' ? 'opacity-85' : ''
                                                }`}
                                            >
                                                <div className="space-y-3 flex-1 w-full">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <span className="bg-bvred text-white text-sm font-display px-3 py-1 uppercase border-4 border-bvblack shadow-[2px_2px_0_0_#111]">
                                                            {item.Kloter}
                                                        </span>
                                                        {item.OrderID && (
                                                            <span className="bg-bvyellow text-bvblack text-xs font-display px-2.5 py-1 uppercase border-2 border-bvblack">
                                                                {item.OrderID}
                                                            </span>
                                                        )}
                                                        <span className={`text-xs font-display px-2.5 py-1 uppercase border-2 border-bvblack ${badge.cls}`}>
                                                            {badge.label}
                                                        </span>
                                                        {item.jam && (
                                                            <span className="text-xs font-bold text-gray-500">
                                                                🕒 {item.jam}
                                                            </span>
                                                        )}
                                                    </div>

                                                    <h3 className="font-display text-2xl uppercase leading-none break-words">
                                                        {item.NamaPemesan}
                                                    </h3>

                                                    <div className="bg-bvcream p-4 border-4 border-bvblack">
                                                        <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                                                            <p className="text-xs font-bold uppercase text-gray-500">📍 Alamat Tujuan:</p>
                                                            <span className={`text-[11px] font-display uppercase px-2 py-0.5 border-2 border-bvblack ${hasGps ? 'bg-green-300 text-bvblack' : 'bg-gray-200 text-gray-600'}`}>
                                                                {hasGps ? '✓ TITIK GPS AKURAT' : 'ALAMAT TEKS'}
                                                            </span>
                                                        </div>
                                                        <p className="font-bold text-base sm:text-lg whitespace-pre-wrap leading-snug break-words">
                                                            {alamatTampil}
                                                        </p>
                                                    </div>

                                                    <p className="text-sm font-bold border-l-4 border-bvblack pl-3 text-gray-700">
                                                        📦 Bawaan: {item.DetailPesanan}
                                                    </p>
                                                </div>

                                                <div className="w-full md:w-56 flex flex-col gap-3 shrink-0">
                                                    {item.OrderID && statusKirim === 'DIPROSES' && (
                                                        <div className="bg-gray-200 text-gray-700 border-4 border-bvblack px-4 py-3 font-display text-xs uppercase text-center">
                                                            ⏳ TUNGGU ADMIN KEMAS
                                                        </div>
                                                    )}

                                                    {item.OrderID && statusKirim === 'DIKEMAS' && (
                                                        <button
                                                            type="button"
                                                            disabled={updatingOrderId === item.OrderID}
                                                            onClick={() => handleUpdateKirim(item.OrderID, 'DIKIRIM')}
                                                            className="bg-bvyellow text-bvblack border-4 border-bvblack px-5 py-4 font-display text-base uppercase text-center shadow-[4px_4px_0_0_#111] hover:bg-bvblack hover:text-white transition-colors block w-full disabled:opacity-50"
                                                        >
                                                            {updatingOrderId === item.OrderID ? 'MEMPROSES...' : '🛵 AMBIL & KIRIM'}
                                                        </button>
                                                    )}

                                                    {item.OrderID && statusKirim === 'DIKIRIM' && (
                                                        <button
                                                            type="button"
                                                            disabled={updatingOrderId === item.OrderID}
                                                            onClick={() => handleUpdateKirim(item.OrderID, 'SELESAI')}
                                                            className="bg-green-400 text-bvblack border-4 border-bvblack px-5 py-4 font-display text-base uppercase text-center shadow-[4px_4px_0_0_#111] hover:bg-bvblack hover:text-white transition-colors block w-full disabled:opacity-50"
                                                        >
                                                            {updatingOrderId === item.OrderID ? 'MEMPROSES...' : '✅ PESANAN SAMPAI'}
                                                        </button>
                                                    )}

                                                    {waNumber ? (
                                                        <a
                                                            href={`https://wa.me/${waNumber}?text=${encodeURIComponent(waText)}`}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="bg-[#25D366] text-white border-4 border-bvblack px-5 py-4 font-display text-base uppercase text-center shadow-[4px_4px_0_0_#111] hover:bg-green-600 transition-colors block w-full"
                                                        >
                                                            KABARI PEMBELI 💬
                                                        </a>
                                                    ) : (
                                                        <span className="bg-gray-200 text-gray-500 border-4 border-gray-400 px-5 py-3 font-display text-xs uppercase text-center block w-full">
                                                            NO. WA TIDAK ADA
                                                        </span>
                                                    )}

                                                    {mapsUrl && statusKirim !== 'SELESAI' && (
                                                        <a
                                                            href={mapsUrl}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="bg-bvblack text-white border-4 border-bvblack px-5 py-4 font-display text-base uppercase text-center shadow-[4px_4px_0_0_#111] hover:bg-bvred transition-colors block w-full"
                                                        >
                                                            {hasGps ? 'BUKA TITIK GPS 🧭' : 'CARI DI MAPS 🧭'}
                                                        </a>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        ))
                    )}
                </div>

            </div>

            {/* Modal Ganti Kata Sandi Kurir */}
            {showPasswordModal && (
                <div className="fixed inset-0 bg-bvblack/75 z-50 flex items-center justify-center p-4" onClick={() => setShowPasswordModal(false)}>
                    <div className="bg-white border-4 border-bvblack shadow-brutal-lg p-6 w-full max-w-md" onClick={e => e.stopPropagation()}>
                        <h3 className="text-2xl font-display uppercase mb-4">🔑 GANTI KATA SANDI</h3>
                        {cpStatus.error && <div className="bg-bvred text-white border-2 border-bvblack p-2.5 mb-3 text-xs font-bold uppercase">⚠️ {cpStatus.error}</div>}
                        {cpStatus.success && <div className="bg-green-200 text-bvblack border-2 border-bvblack p-2.5 mb-3 text-xs font-bold uppercase">✓ {cpStatus.success}</div>}
                        <form onSubmit={handleChangePassword} className="space-y-3 font-bold">
                            <input type="password" required placeholder="KATA SANDI LAMA" value={cpForm.oldPassword} onChange={e => setCpForm({ ...cpForm, oldPassword: e.target.value })} className="w-full border-4 border-bvblack p-3 bg-bvcream focus:bg-white outline-none text-sm" />
                            <input type="password" required minLength={6} placeholder="KATA SANDI BARU (MIN 6 KARAKTER)" value={cpForm.newPassword} onChange={e => setCpForm({ ...cpForm, newPassword: e.target.value })} className="w-full border-4 border-bvblack p-3 bg-bvcream focus:bg-white outline-none text-sm" />
                            <input type="password" required minLength={6} placeholder="ULANGI KATA SANDI BARU" value={cpForm.confirmPassword} onChange={e => setCpForm({ ...cpForm, confirmPassword: e.target.value })} className="w-full border-4 border-bvblack p-3 bg-bvcream focus:bg-white outline-none text-sm" />
                            <div className="flex gap-3 pt-2">
                                <button type="button" onClick={() => setShowPasswordModal(false)} className="flex-1 border-4 border-bvblack p-3 text-sm hover:bg-bvcream">TUTUP</button>
                                <button type="submit" disabled={isChangingPass} className="flex-1 bg-bvred text-white border-4 border-bvblack p-3 font-display text-sm uppercase hover:bg-bvblack disabled:opacity-50">
                                    {isChangingPass ? 'MENYIMPAN...' : 'PERBARUI'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}