"use client";
import { useState, useEffect, useCallback } from 'react';

const AUTH_STORAGE_KEY = 'mieJebewAdminAuth';

const STATUS_KIRIM_META = {
    DIPROSES: { label: '🍳 DIPROSES', cls: 'bg-white text-bvblack' },
    DIKEMAS: { label: '📦 DIKEMAS', cls: 'bg-bvyellow text-bvblack' },
    DIKIRIM: { label: '🛵 DIKIRIM KURIR', cls: 'bg-blue-400 text-white' },
    SELESAI: { label: '✅ SELESAI', cls: 'bg-bvblack text-bvyellow' }
};

const normalizeStatusBayar = (raw) => {
    const val = String(raw || 'BERHASIL').trim().toUpperCase();
    return val || 'BERHASIL';
};

const normalizeStatusKirim = (raw) => {
    const val = String(raw || 'DIPROSES').trim().toUpperCase();
    return STATUS_KIRIM_META[val] ? val : 'DIPROSES';
};

const extractDriveId = (url) => {
    if (!url) return null;
    const patterns = [
        /lh3\.googleusercontent\.com\/d\/([a-zA-Z0-9_-]+)/,
        /drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/,
        /[?&]id=([a-zA-Z0-9_-]+)/
    ];
    for (const regex of patterns) {
        const match = String(url).match(regex);
        if (match && match[1]) return match[1];
    }
    return null;
};

const getBuktiCandidates = (url) => {
    if (!url) return [];
    const list = [];
    const driveId = extractDriveId(url);
    if (driveId) {
        list.push(`https://drive.google.com/thumbnail?id=${driveId}&sz=w1000`);
        list.push(`https://lh3.googleusercontent.com/d/${driveId}=w1000`);
    }
    list.push(url);
    return [...new Set(list)];
};

export default function AdminDashboard() {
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

    // State Data
    const [view, setView] = useState('overview');
    const [pesananData, setPesananData] = useState([]);
    const [menuData, setMenuData] = useState([]);
    const [loadingData, setLoadingData] = useState(false);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [fetchError, setFetchError] = useState('');
    const [verifyingId, setVerifyingId] = useState(null);

    // State Modal Bukti Pembayaran + Fallback Gambar Drive
    const [selectedBukti, setSelectedBukti] = useState(null);
    const [buktiSrcIndex, setBuktiSrcIndex] = useState(0);
    const [buktiGagalLoad, setBuktiGagalLoad] = useState(false);

    // State Filter Laporan
    const [filterBulan, setFilterBulan] = useState('semua');
    const [filterTahun, setFilterTahun] = useState('semua');

    // State Modal Form Menu
    const [showModal, setShowModal] = useState(false);
    const [editId, setEditId] = useState(null);
    const [formMenu, setFormMenu] = useState({ nama: '', deskripsi: '', harga: '', stok: '', gambar: '' });
    const [isSaving, setIsSaving] = useState(false);

    const [isSidebarOpen, setIsSidebarOpen] = useState(false);

    const formatWA = (nomor) => {
        if (!nomor) return '';
        const no = String(nomor).replace(/\D/g, '');
        if (!no) return '';
        if (no.startsWith('0')) return '62' + no.substring(1);
        if (no.startsWith('8')) return '62' + no;
        return no;
    };

    const formatImg = (url) => {
        if (!url) return '';
        const driveId = extractDriveId(url);
        if (driveId) return `https://drive.google.com/thumbnail?id=${driveId}&sz=w800`;
        return String(url).trim();
    };

    const forceLogout = useCallback((pesan = '') => {
        sessionStorage.removeItem(AUTH_STORAGE_KEY);
        setToken('');
        setCurrentUser(null);
        setIsLoggedIn(false);
        setPesananData([]);
        setSelectedBukti(null);
        setShowPasswordModal(false);
        setAuthMode('login');
        if (pesan) setAuthError(pesan);
    }, []);

    // === 1. FETCH DATA ===
    const fetchData = useCallback(async (activeToken, { silent = false } = {}) => {
        const usedToken = activeToken ?? token;
        if (!usedToken) return;

        if (silent) setIsRefreshing(true);
        else setLoadingData(true);

        try {
            const [resPesanan, resMenu] = await Promise.all([
                fetch(`/api/gas?action=getPesanan&token=${encodeURIComponent(usedToken)}`).then(r => r.json()),
                fetch('/api/gas?action=getMenu').then(r => r.json())
            ]);

            if (resPesanan.unauthorized) {
                forceLogout('Sesi Anda telah berakhir. Silakan login kembali.');
                return;
            }

            if (resPesanan.result === 'success' && Array.isArray(resPesanan.data)) {
                setPesananData([...resPesanan.data].reverse());
                setFetchError('');
            } else {
                setFetchError(resPesanan.message || 'Gagal memuat daftar pesanan.');
            }

            if (resMenu.result === 'success' && Array.isArray(resMenu.data)) {
                setMenuData(resMenu.data);
            }
        } catch {
            setFetchError('Koneksi bermasalah saat menyinkronkan data server.');
        } finally {
            setLoadingData(false);
            setIsRefreshing(false);
        }
    }, [token, forceLogout]);

    // Pulihkan sesi dari sessionStorage saat tab dimuat ulang
    useEffect(() => {
        try {
            const saved = JSON.parse(sessionStorage.getItem(AUTH_STORAGE_KEY) || 'null');
            if (saved && saved.token && saved.user) {
                setToken(saved.token);
                setCurrentUser(saved.user);
                setIsLoggedIn(true);
                fetchData(saved.token);
            }
        } catch {
            sessionStorage.removeItem(AUTH_STORAGE_KEY);
        }
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    // Auto-polling 30 detik saat admin login
    useEffect(() => {
        if (!isLoggedIn || !token) return;
        const poller = setInterval(() => {
            fetchData(token, { silent: true });
        }, 30000);
        return () => clearInterval(poller);
    }, [isLoggedIn, token, fetchData]);

    useEffect(() => {
        setBuktiSrcIndex(0);
        setBuktiGagalLoad(false);
    }, [selectedBukti]);

    // === 2. HANDLER AUTENTIKASI ===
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
                    role: 'ADMIN'
                })
            });
            const data = await res.json();
            if (data.result === 'success' && data.token) {
                setToken(data.token);
                setCurrentUser(data.user);
                setIsLoggedIn(true);
                setPassword('');
                sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify({ token: data.token, user: data.user }));
                fetchData(data.token);
            } else {
                setAuthError(data.message || 'Username atau kata sandi salah!');
            }
        } catch {
            setAuthError('Koneksi gagal! Periksa internet Anda.');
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
                    role: 'ADMIN'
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
                    role: 'ADMIN'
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
        if (!confirm('Yakin keluar dari Dashboard Admin?')) return;
        try {
            await fetch('/api/gas', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'logout', token })
            });
        } catch {}
        forceLogout('');
    };

    // === 3. FUNGSI CRUD MENU ===
    const simpanMenu = async (e) => {
        e.preventDefault();
        setIsSaving(true);
        const finalImgUrl = formatImg(formMenu.gambar);
        try {
            const res = await fetch('/api/gas', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: editId ? 'editMenu' : 'tambahMenu',
                    id: editId,
                    ...formMenu,
                    gambar: finalImgUrl,
                    token
                })
            });
            const data = await res.json();
            if (data.unauthorized) { forceLogout('Sesi berakhir.'); return; }
            if (data.result === 'success') {
                setShowModal(false);
                await fetchData(token, { silent: true });
            } else {
                alert(data.message || 'Gagal menyimpan menu!');
            }
        } catch {
            alert('Koneksi gagal saat menyimpan menu!');
        } finally {
            setIsSaving(false);
        }
    };

    const hapusMenu = async (id) => {
        if (!confirm('Yakin hapus permanen?')) return;
        try {
            const res = await fetch('/api/gas', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'deleteMenu', id, token })
            });
            const data = await res.json();
            if (data.unauthorized) { forceLogout('Sesi berakhir.'); return; }
            if (data.result === 'success') {
                await fetchData(token, { silent: true });
            } else {
                alert(data.message || 'Gagal menghapus menu!');
            }
        } catch {
            alert('Koneksi gagal saat menghapus menu!');
        }
    };

    const openEditModal = (menu) => {
        setEditId(menu.ID);
        setFormMenu({
            nama: menu.Nama,
            deskripsi: menu.Deskripsi,
            harga: menu.Harga,
            stok: menu.Stok,
            gambar: menu.Gambar || ''
        });
        setShowModal(true);
    };

    const openAddModal = () => {
        setEditId(null);
        setFormMenu({ nama: '', deskripsi: '', harga: '', stok: '', gambar: '' });
        setShowModal(true);
    };

    // === 4. VERIFIKASI PEMBAYARAN, STATUS KIRIM & HAPUS PESANAN ===
    const handleVerifikasi = async (orderId, statusBaru) => {
        const pesan = statusBaru === 'BERHASIL'
            ? `Terima pembayaran untuk ${orderId}? Pesanan akan masuk ke Dashboard Kurir.`
            : `Tolak pesanan ${orderId}? Stok menu akan otomatis dikembalikan.`;
        if (!confirm(pesan)) return;

        setVerifyingId(orderId);
        try {
            const res = await fetch('/api/gas', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'updateStatusPesanan', orderId, statusBaru, token })
            });
            const data = await res.json();
            if (data.unauthorized) { forceLogout('Sesi berakhir.'); return; }
            if (data.result === 'success') {
                setSelectedBukti(null);
                await fetchData(token, { silent: true });
            } else {
                alert(data.message || 'Gagal memperbarui status.');
            }
        } catch {
            alert('Koneksi gagal.');
        } finally {
            setVerifyingId(null);
        }
    };

    const handleUpdateKirim = async (orderId, statusPengiriman) => {
        setVerifyingId(orderId);
        try {
            const res = await fetch('/api/gas', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'updateStatusPengiriman', orderId, statusPengiriman, token })
            });
            const data = await res.json();
            if (data.unauthorized) { forceLogout('Sesi berakhir.'); return; }
            if (data.result === 'success') {
                await fetchData(token, { silent: true });
            } else {
                alert(data.message || 'Gagal memperbarui status pengiriman.');
            }
        } catch {
            alert('Koneksi gagal.');
        } finally {
            setVerifyingId(null);
        }
    };

    const handleHapusPesanan = async (p) => {
        const statusNow = normalizeStatusBayar(p.Status);
        const label = p.OrderID || p.NamaPemesan;
        const infoStok = (statusNow === 'MENUNGGU_BAYAR' || statusNow === 'MENUNGGU_VERIFIKASI')
            ? '\n(Stok yang tertahan akan otomatis dikembalikan)'
            : '';
        if (!confirm(`Yakin hapus permanen pesanan ${label} dari List Harian?${infoStok}`)) return;

        const keyId = p.OrderID || `${p.Timestamp}-${p.NamaPemesan}`;
        setVerifyingId(keyId);
        try {
            const res = await fetch('/api/gas', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'deletePesanan',
                    orderId: p.OrderID || '',
                    timestamp: p.Timestamp,
                    nama: p.NamaPemesan,
                    token
                })
            });
            const data = await res.json();
            if (data.unauthorized) { forceLogout('Sesi berakhir.'); return; }
            if (data.result === 'success') {
                await fetchData(token, { silent: true });
            } else {
                alert(data.message || 'Gagal menghapus pesanan.');
            }
        } catch {
            alert('Koneksi gagal saat menghapus pesanan.');
        } finally {
            setVerifyingId(null);
        }
    };

    // === 5. KALKULASI DASHBOARD & LAPORAN ===
    const isLunas = (status) => normalizeStatusBayar(status) === 'BERHASIL';
    const pesananLunas = pesananData.filter(p => isLunas(p.Status));
    const pesananPerluVerifikasi = pesananData.filter(p => normalizeStatusBayar(p.Status) === 'MENUNGGU_VERIFIKASI');
    const totalPendapatanUmum = pesananLunas.reduce((sum, p) => sum + (parseInt(p.TotalHarga, 10) || 0), 0);

    const groupedByDateAll = pesananData.reduce((acc, row) => {
        const dateObj = new Date(row.Timestamp);
        const validDate = !Number.isNaN(dateObj.getTime());
        const tglKey = validDate
            ? dateObj.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
            : 'Lainnya';
        const jam = validDate
            ? `${dateObj.getHours().toString().padStart(2, '0')}:${dateObj.getMinutes().toString().padStart(2, '0')}`
            : String(row.Timestamp || '');
        if (!acc[tglKey]) acc[tglKey] = { pesanan: [], subtotal: 0, count: 0 };
        acc[tglKey].pesanan.push({ ...row, jam });
        if (isLunas(row.Status)) {
            acc[tglKey].subtotal += (parseInt(row.TotalHarga, 10) || 0);
        }
        acc[tglKey].count += 1;
        return acc;
    }, {});

    const availableYears = [...new Set(pesananLunas.map(p => {
        const d = new Date(p.Timestamp);
        return Number.isNaN(d.getTime()) ? null : d.getFullYear();
    }).filter(Boolean))].sort((a, b) => b - a);

    const pesananLaporanFiltered = pesananLunas.filter(p => {
        const d = new Date(p.Timestamp);
        if (Number.isNaN(d.getTime())) return filterBulan === 'semua' && filterTahun === 'semua';
        const matchBulan = filterBulan === 'semua' || (d.getMonth() + 1).toString() === filterBulan;
        const matchTahun = filterTahun === 'semua' || d.getFullYear().toString() === filterTahun;
        return matchBulan && matchTahun;
    });

    const laporanTotalOmset = pesananLaporanFiltered.reduce((sum, p) => sum + (parseInt(p.TotalHarga, 10) || 0), 0);

    const laporanGroupedHarian = pesananLaporanFiltered.reduce((acc, row) => {
        const dateObj = new Date(row.Timestamp);
        const tglKey = Number.isNaN(dateObj.getTime())
            ? 'Lainnya'
            : dateObj.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
        if (!acc[tglKey]) acc[tglKey] = { subtotal: 0, count: 0 };
        acc[tglKey].subtotal += (parseInt(row.TotalHarga, 10) || 0);
        acc[tglKey].count += 1;
        return acc;
    }, {});

    const cetakPDF = () => {
        if (pesananLaporanFiltered.length === 0) {
            alert('Data kosong, tidak ada yang bisa dicetak.');
            return;
        }

        const menuCount = {};
        pesananLaporanFiltered.forEach(row => {
            if (row.DetailPesanan) {
                const items = String(row.DetailPesanan).split(',');
                items.forEach(item => {
                    const match = item.trim().match(/^(\d+)x\s+(.+)$/);
                    if (match) {
                        const qty = parseInt(match[1], 10);
                        const name = match[2];
                        menuCount[name] = (menuCount[name] || 0) + qty;
                    }
                });
            }
        });

        let bestMenu = '-';
        let maxQty = 0;
        for (const [name, qty] of Object.entries(menuCount)) {
            if (qty > maxQty) { maxQty = qty; bestMenu = name; }
        }

        let tbodyHtml = '';
        for (const [tgl, stat] of Object.entries(laporanGroupedHarian)) {
            tbodyHtml += `<tr><td>${tgl}</td><td>${stat.count}</td><td class="text-right">${stat.subtotal.toLocaleString('id-ID')}</td></tr>`;
        }

        const periodeBulan = filterBulan !== 'semua' ? `Bulan ${filterBulan}` : 'Semua Bulan';
        const periodeTahun = filterTahun !== 'semua' ? filterTahun : 'Semua Tahun';
        const printDate = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });

        const printHTML = `
        <!DOCTYPE html>
        <html lang="id">
        <head>
            <meta charset="UTF-8">
            <title>Laporan Penjualan - Mie Jebew</title>
            <style>
                @page { size: 210mm 297mm; margin: 0; }
                html, body { margin: 0; padding: 0; background-color: #ffffff; font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; color: #111111; }
                .page { width: 210mm; min-height: 297mm; margin: 0 auto; padding: 18mm 18mm 12mm 18mm; display: flex; flex-direction: column; justify-content: space-between; position: relative; }
                .header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 3px solid #111111; padding-bottom: 12px; margin-bottom: 24px; }
                .brand-title { font-size: 24pt; font-weight: 900; margin: 0; text-transform: uppercase; }
                .brand-title span { color: #FF2A2A; }
                .report-meta { text-align: right; font-size: 10pt; color: #555555; }
                .report-meta strong { color: #111111; display: block; font-size: 12pt; margin-bottom: 4px; text-transform: uppercase; }
                .summary-grid { display: flex; gap: 16px; margin-bottom: 32px; }
                .summary-card { flex: 1; border: 2px solid #111111; padding: 16px; background-color: #FAFAFA; }
                .summary-label { font-size: 9.5pt; font-weight: bold; text-transform: uppercase; color: #666; margin-bottom: 8px; }
                .summary-value { font-size: 18pt; font-weight: 900; color: #111111; margin: 0; }
                .highlight { color: #FF2A2A; }
                .section-title { font-size: 14pt; font-weight: bold; border-bottom: 1px solid #E5E7EB; padding-bottom: 8px; margin-bottom: 16px; text-transform: uppercase; }
                table { width: 100%; border-collapse: collapse; font-size: 10pt; }
                thead th { background-color: #111111; color: #ffffff; font-weight: bold; text-align: left; padding: 10px 12px; text-transform: uppercase; font-size: 9pt; }
                tbody td { border-bottom: 1px solid #E5E7EB; padding: 10px 12px; }
                tbody tr:nth-child(even) { background-color: #F9FAFB; }
                .text-right { text-align: right; } .font-bold { font-weight: bold; }
                .signature-block { margin-top: 48px; display: flex; justify-content: flex-end; }
                .signature-box { text-align: center; width: 200px; }
                .signature-line { border-top: 1px solid #111; margin-top: 60px; padding-top: 8px; font-weight: bold; font-size: 10pt; text-transform: uppercase; }
                .signature-role { font-size: 9pt; color: #666; }
                .page-footer { flex-shrink: 0; margin-top: auto; padding-top: 4mm; display: flex; justify-content: space-between; font-size: 8.5pt; color: #64748b; }
            </style>
        </head>
        <body onload="setTimeout(function(){ window.print(); window.close(); }, 500);">
            <div class="page">
                <div>
                    <header class="header">
                        <h1 class="brand-title">MIE <span>JEBEW.</span></h1>
                        <div class="report-meta">
                            <strong>Laporan Penjualan</strong>
                            Periode Filter: ${periodeBulan} ${periodeTahun}<br>
                            Dicetak: ${printDate}
                        </div>
                    </header>
                    <div class="summary-grid">
                        <div class="summary-card">
                            <div class="summary-label">Omset Terfilter</div>
                            <div class="summary-value highlight">Rp ${laporanTotalOmset.toLocaleString('id-ID')}</div>
                        </div>
                        <div class="summary-card">
                            <div class="summary-label">Total Transaksi</div>
                            <div class="summary-value">${pesananLaporanFiltered.length}</div>
                        </div>
                        <div class="summary-card">
                            <div class="summary-label">Menu Terlaris</div>
                            <div class="summary-value" style="font-size: 14pt; padding-top: 4px;">${bestMenu}</div>
                        </div>
                    </div>
                    <h2 class="section-title">Detail Omset Harian</h2>
                    <table>
                        <thead>
                            <tr><th>Tanggal</th><th>Jumlah Transaksi</th><th class="text-right">Omset Harian (Rp)</th></tr>
                        </thead>
                        <tbody>
                            ${tbodyHtml}
                            <tr>
                                <td colspan="2" class="font-bold text-right" style="background-color: #FAFAFA; border-top: 2px solid #111;">TOTAL KESELURUHAN</td>
                                <td class="font-bold text-right highlight" style="background-color: #FAFAFA; border-top: 2px solid #111;">${laporanTotalOmset.toLocaleString('id-ID')}</td>
                            </tr>
                        </tbody>
                    </table>
                    <div class="signature-block">
                        <div class="signature-box">
                            <div class="signature-line">Admin Mie Jebew</div>
                            <div class="signature-role">Manajer Operasional</div>
                        </div>
                    </div>
                </div>
                <footer class="page-footer">
                    <span>Mie Jebew Gorontalo - Laporan Internal</span>
                    <span>Dicetak: ${printDate}</span>
                </footer>
            </div>
        </body>
        </html>
        `;

        const printWindow = window.open('', '_blank');
        if (!printWindow) {
            alert('Pop-up diblokir browser. Izinkan pop-up untuk mencetak PDF.');
            return;
        }
        printWindow.document.write(printHTML);
        printWindow.document.close();
    };

    const downloadCSV = () => {
        if (pesananLaporanFiltered.length === 0) {
            alert('Data kosong, tidak ada yang bisa diunduh.');
            return;
        }

        const csvRows = ['Timestamp,OrderID,Nama Pemesan,No HP,Alamat,Detail Pesanan,Kloter,Status Pengiriman,Total Harga'];
        pesananLaporanFiltered.forEach(row => {
            const esc = (val) => `"${String(val || '').replace(/"/g, '""')}"`;
            const noHpAman = row.NoHp ? `="${String(row.NoHp).replace(/"/g, '')}"` : '"-"';
            csvRows.push([
                esc(row.Timestamp),
                esc(row.OrderID),
                esc(row.NamaPemesan),
                noHpAman,
                esc(row.Alamat),
                esc(row.DetailPesanan),
                esc(row.Kloter),
                esc(row.StatusPengiriman || 'DIPROSES'),
                row.TotalHarga || 0
            ].join(','));
        });

        const blob = new Blob([csvRows.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const namaBulanStr = filterBulan !== 'semua' ? `_Bulan-${filterBulan}` : '';
        const namaTahunStr = filterTahun !== 'semua' ? `_Tahun-${filterTahun}` : '';

        const link = document.createElement('a');
        link.href = url;
        link.download = `Laporan_Mie_Jebew${namaBulanStr}${namaTahunStr}.csv`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    };

    // === RENDER LAYAR LOGIN & LUPA KATA SANDI ===
    if (!isLoggedIn) {
        return (
            <div className="flex min-h-screen w-full items-center justify-center p-4 bg-bvcream">
                <div className="bg-white border-4 border-bvblack shadow-brutal-lg p-8 md:p-10 w-full max-w-sm text-center">
                    <h1 className="text-4xl font-display text-bvblack mb-2 uppercase">
                        ADMIN <span className="text-bvred">MIE JEBEW.</span>
                    </h1>
                    <p className="font-bold text-gray-500 mb-6 uppercase text-xs">
                        {authMode === 'login' && 'AREA TERBATAS • LOGIN AKUN'}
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
                                className="bg-bvred text-white border-4 border-bvblack p-4 font-display text-xl w-full uppercase shadow-[4px_4px_0_0_#111] hover:translate-x-1 hover:translate-y-1 transition-all disabled:opacity-50"
                            >
                                {isAuthLoading ? 'MEMERIKSA...' : 'LOGIN'}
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
                                placeholder="EMAIL ADMIN TERDAFTAR"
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

    const buktiCandidates = selectedBukti ? getBuktiCandidates(selectedBukti.url) : [];
    const currentBuktiSrc = buktiCandidates[buktiSrcIndex] || '';
    const selectedDriveId = selectedBukti ? extractDriveId(selectedBukti.url) : null;
    const buktiFullUrl = selectedDriveId
        ? `https://drive.google.com/file/d/${selectedDriveId}/view`
        : (selectedBukti?.url || '');

    // === RENDER LAYOUT DASHBOARD ===
    return (
        <div className="flex h-screen w-full bg-bvcream overflow-hidden">
            {isSidebarOpen && <div className="fixed inset-0 bg-bvblack/50 z-30 md:hidden" onClick={() => setIsSidebarOpen(false)}></div>}

            <aside className={`fixed md:relative inset-y-0 left-0 z-40 w-64 bg-white border-r-4 border-bvblack flex flex-col justify-between transform transition-transform duration-300 ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}`}>
                <div>
                    <div className="h-20 flex items-center px-6 border-b-4 border-bvblack bg-bvyellow">
                        <h1 className="text-2xl font-display text-bvblack uppercase">ADMIN.</h1>
                    </div>
                    <nav className="p-4 space-y-3 mt-2 font-display uppercase">
                        {['overview', 'orders', 'laporan', 'foods'].map((tab) => (
                            <button
                                key={tab}
                                onClick={() => { setView(tab); setIsSidebarOpen(false); }}
                                className={`w-full flex items-center justify-between px-4 py-3 border-4 border-bvblack transition-all shadow-[2px_2px_0_0_#111] hover:translate-x-1 hover:translate-y-1 ${view === tab ? 'bg-bvred text-white' : 'bg-white text-bvblack'}`}
                            >
                                <span>{tab === 'overview' ? 'DASHBOARD' : tab === 'orders' ? 'LIST HARIAN' : tab === 'laporan' ? 'LAPORAN' : 'MENU STOK'}</span>
                                {tab === 'orders' && pesananPerluVerifikasi.length > 0 && (
                                    <span className="bg-bvyellow text-bvblack border-2 border-bvblack px-2 py-0.5 text-xs">
                                        {pesananPerluVerifikasi.length}
                                    </span>
                                )}
                            </button>
                        ))}
                    </nav>
                </div>
                <div className="p-4 mb-4 space-y-2">
                    <button onClick={openAddModal} className="w-full bg-bvblack text-white border-4 border-bvblack p-3 font-display uppercase hover:bg-bvyellow hover:text-bvblack transition-colors shadow-[4px_4px_0_0_#111]">
                        + MENU BARU
                    </button>
                    <button
                        type="button"
                        onClick={() => { setCpStatus({ error: '', success: '' }); setShowPasswordModal(true); setIsSidebarOpen(false); }}
                        className="w-full bg-bvcream text-bvblack border-4 border-bvblack p-2.5 text-xs font-display uppercase hover:bg-bvyellow transition-colors"
                    >
                        🔑 GANTI SANDI
                    </button>
                    <button
                        type="button"
                        onClick={handleLogout}
                        className="w-full bg-white text-bvred border-4 border-bvblack p-2.5 text-xs font-display uppercase hover:bg-bvred hover:text-white transition-colors"
                    >
                        🚪 KELUAR
                    </button>
                </div>
            </aside>

            <main className="flex-1 flex flex-col h-screen overflow-hidden">
                <header className="h-20 bg-white border-b-4 border-bvblack flex items-center justify-between px-6 shrink-0">
                    <button onClick={() => setIsSidebarOpen(true)} className="md:hidden font-display text-xl bg-bvyellow border-2 border-bvblack px-3 py-1 shadow-[2px_2px_0_0_#111]">MENU</button>
                    <div className="ml-auto font-display text-lg uppercase flex items-center gap-3">
                        <button
                            type="button"
                            onClick={() => fetchData(token, { silent: pesananData.length > 0 })}
                            disabled={loadingData || isRefreshing}
                            className="bg-bvyellow text-bvblack border-2 border-bvblack px-3 py-1.5 text-xs sm:text-sm font-display uppercase shadow-[2px_2px_0_0_#111] hover:bg-bvblack hover:text-white active:translate-x-0.5 active:translate-y-0.5 transition-all disabled:opacity-50"
                        >
                            {loadingData || isRefreshing ? '⏳ MENYEGARKAN...' : '🔄 REFRESH'}
                        </button>
                        <span className="hidden sm:inline text-sm">HALLO, {currentUser?.username || 'ADMIN'}!</span>
                        <div className="w-10 h-10 bg-bvred border-2 border-bvblack text-white flex items-center justify-center shadow-[2px_2px_0_0_#111]">AD</div>
                    </div>
                </header>

                <div className="flex-1 overflow-y-auto p-4 md:p-8 custom-scrollbar">
                    {loadingData && <p className="font-display text-xl uppercase mb-4 animate-pulse">Memuat Data dari Server...</p>}

                    {fetchError && (
                        <div className="bg-bvred text-white border-4 border-bvblack p-4 mb-6 font-bold uppercase shadow-brutal">
                            ⚠️ {fetchError}
                        </div>
                    )}

                    {view === 'overview' && (
                        <div className="space-y-6">
                            <h2 className="text-4xl font-display uppercase border-b-4 border-bvblack pb-2">DASHBOARD</h2>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                                <div className="bg-bvyellow p-6 border-4 border-bvblack shadow-brutal">
                                    <h3 className="text-5xl font-display">{pesananLunas.length}</h3>
                                    <p className="font-bold uppercase mt-2">Pesanan Lunas</p>
                                </div>
                                <div className="bg-white p-6 border-4 border-bvblack shadow-brutal">
                                    <h3 className="text-5xl font-display text-bvblack">{pesananPerluVerifikasi.length}</h3>
                                    <p className="font-bold uppercase mt-2">Perlu Verifikasi</p>
                                </div>
                                <div className="bg-bvcream p-6 border-4 border-bvblack shadow-brutal">
                                    <h3 className="text-5xl font-display text-bvred">Rp{totalPendapatanUmum.toLocaleString('id-ID')}</h3>
                                    <p className="font-bold uppercase mt-2">Total Omset Lunas</p>
                                </div>
                            </div>
                        </div>
                    )}

                    {view === 'orders' && (
                        <div className="space-y-6">
                            <div className="flex flex-wrap items-end justify-between gap-2 border-b-4 border-bvblack pb-2">
                                <h2 className="text-4xl font-display uppercase">LIST HARIAN</h2>
                                <span className="text-xs font-bold uppercase text-gray-600">Auto-Sync 30 Detik</span>
                            </div>

                            {Object.entries(groupedByDateAll).length === 0 && !loadingData ? (
                                <div className="bg-white border-4 border-bvblack shadow-brutal p-10 text-center font-display text-xl uppercase">
                                    Belum ada pesanan masuk.
                                </div>
                            ) : (
                                Object.entries(groupedByDateAll).map(([tgl, obj]) => (
                                    <div key={tgl} className="bg-white border-4 border-bvblack shadow-brutal mb-8 overflow-hidden">
                                        <div className="bg-bvblack text-white p-4 flex justify-between items-center flex-wrap gap-2 border-b-4 border-bvblack">
                                            <h4 className="font-display text-xl uppercase">📅 {tgl}</h4>
                                            <span className="bg-bvyellow text-bvblack border-2 border-bvblack px-3 py-1 font-display text-sm">OMSET LUNAS: Rp{obj.subtotal.toLocaleString('id-ID')}</span>
                                        </div>
                                        <div className="overflow-x-auto">
                                            <table className="w-full text-left font-bold text-sm whitespace-nowrap">
                                                <thead className="bg-bvcream border-b-4 border-bvblack uppercase">
                                                    <tr>
                                                        <th className="px-4 py-3">Nama & Pesanan</th>
                                                        <th className="px-4 py-3">Waktu</th>
                                                        <th className="px-4 py-3">Kloter</th>
                                                        <th className="px-4 py-3">Total</th>
                                                        <th className="px-4 py-3">Bukti Bayar</th>
                                                        <th className="px-4 py-3">Status</th>
                                                        <th className="px-4 py-3">Aksi</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y-2 divide-bvblack">
                                                    {obj.pesanan.map((p, i) => {
                                                        const statusTampil = normalizeStatusBayar(p.Status);
                                                        const statusKirim = statusTampil === 'BERHASIL' ? normalizeStatusKirim(p.StatusPengiriman) : '';
                                                        const kirimMeta = statusKirim ? STATUS_KIRIM_META[statusKirim] : null;
                                                        const waNumber = formatWA(p.NoHp);
                                                        const rowKey = p.OrderID || `${p.Timestamp}-${p.NamaPemesan}-${i}`;
                                                        const deleteLockKey = p.OrderID || `${p.Timestamp}-${p.NamaPemesan}`;

                                                        const waLunasText = `Halo *${p.NamaPemesan}*, pembayaran pesanan${p.OrderID ? ` *${p.OrderID}*` : ''} (Kloter ${p.Kloter}) sudah TERVERIFIKASI LUNAS dan sedang disiapkan! 🔥`;
                                                        const waTolakText = `Halo *${p.NamaPemesan}*, mohon maaf pesanan${p.OrderID ? ` *${p.OrderID}*` : ''} kami *TOLAK* karena bukti pembayaran tidak valid / nominal tidak sesuai. Stok telah dikembalikan. Silakan lakukan pemesanan ulang atau hubungi kami jika ada kekeliruan. 🙏`;

                                                        return (
                                                            <tr key={rowKey} className="hover:bg-gray-100">
                                                                <td className="px-4 py-3">
                                                                    <div>{p.NamaPemesan}</div>
                                                                    {p.OrderID && <div className="text-[11px] text-gray-500">{p.OrderID}</div>}
                                                                    {p.DetailPesanan && <div className="text-xs text-gray-700 font-normal max-w-xs truncate">{p.DetailPesanan}</div>}
                                                                </td>
                                                                <td className="px-4 py-3 text-gray-500">{p.jam}</td>
                                                                <td className="px-4 py-3"><span className="bg-bvred text-white px-2 border-2 border-bvblack">{p.Kloter}</span></td>
                                                                <td className="px-4 py-3 text-bvred">Rp{(parseInt(p.TotalHarga, 10) || 0).toLocaleString('id-ID')}</td>
                                                                <td className="px-4 py-3">
                                                                    {p.BuktiBayar ? (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => setSelectedBukti({
                                                                                orderId: p.OrderID,
                                                                                status: statusTampil,
                                                                                url: p.BuktiBayar,
                                                                                nama: p.NamaPemesan,
                                                                                total: parseInt(p.TotalHarga, 10) || 0,
                                                                                kloter: p.Kloter,
                                                                                detail: p.DetailPesanan
                                                                            })}
                                                                            className="bg-bvyellow text-bvblack font-display border-2 border-bvblack px-3 py-1 shadow-[2px_2px_0_0_#111] hover:bg-bvblack hover:text-white transition-colors uppercase text-xs"
                                                                        >
                                                                            🧾 LIHAT BUKTI
                                                                        </button>
                                                                    ) : (
                                                                        <span className="bg-gray-200 text-gray-500 px-2 py-1 border-2 border-gray-400 text-xs uppercase">KOSONG</span>
                                                                    )}
                                                                </td>

                                                                <td className="px-4 py-3">
                                                                    <div className="flex flex-col gap-1 items-start">
                                                                        <span className={`px-2 py-0.5 border-2 border-bvblack text-[11px] font-display uppercase ${
                                                                            statusTampil === 'BERHASIL' ? 'bg-green-300' :
                                                                            statusTampil === 'MENUNGGU_VERIFIKASI' ? 'bg-bvyellow' :
                                                                            statusTampil === 'MENUNGGU_BAYAR' ? 'bg-blue-200' :
                                                                            'bg-bvred text-white'
                                                                        }`}>
                                                                            {statusTampil.replace(/_/g, ' ')}
                                                                        </span>

                                                                        {kirimMeta && (
                                                                            <span className={`px-2 py-0.5 border-2 border-bvblack text-[11px] font-display uppercase ${kirimMeta.cls}`}>
                                                                                {kirimMeta.label}
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                </td>

                                                                <td className="px-4 py-3">
                                                                    <div className="flex gap-2 items-center flex-wrap">
                                                                        {(statusTampil === 'MENUNGGU_VERIFIKASI' || statusTampil === 'MENUNGGU_BAYAR') && p.OrderID && (
                                                                            <>
                                                                                <button
                                                                                    type="button"
                                                                                    disabled={verifyingId === p.OrderID}
                                                                                    onClick={() => handleVerifikasi(p.OrderID, 'BERHASIL')}
                                                                                    className="bg-green-500 text-white border-2 border-bvblack px-2 py-1 text-xs font-display hover:bg-green-600 disabled:opacity-50"
                                                                                >
                                                                                    ✓ TERIMA
                                                                                </button>
                                                                                <button
                                                                                    type="button"
                                                                                    disabled={verifyingId === p.OrderID}
                                                                                    onClick={() => handleVerifikasi(p.OrderID, 'DITOLAK')}
                                                                                    className="bg-bvred text-white border-2 border-bvblack px-2 py-1 text-xs font-display hover:bg-bvblack disabled:opacity-50"
                                                                                >
                                                                                    ✕ TOLAK
                                                                                </button>
                                                                            </>
                                                                        )}

                                                                        {statusTampil === 'BERHASIL' && statusKirim === 'DIPROSES' && p.OrderID && (
                                                                            <button
                                                                                type="button"
                                                                                disabled={verifyingId === p.OrderID}
                                                                                onClick={() => handleUpdateKirim(p.OrderID, 'DIKEMAS')}
                                                                                className="bg-bvyellow text-bvblack border-2 border-bvblack px-2.5 py-1 text-xs font-display shadow-[2px_2px_0_0_#111] hover:bg-bvblack hover:text-white disabled:opacity-50"
                                                                            >
                                                                                📦 TANDAI DIKEMAS
                                                                            </button>
                                                                        )}

                                                                        {statusTampil === 'BERHASIL' && waNumber && (
                                                                            <a
                                                                                href={`https://wa.me/${waNumber}?text=${encodeURIComponent(waLunasText)}`}
                                                                                target="_blank"
                                                                                rel="noopener noreferrer"
                                                                                className="bg-[#25D366] text-white font-bold border-2 border-bvblack px-2.5 py-1 shadow-[2px_2px_0_0_#111] hover:bg-green-600 text-xs uppercase"
                                                                            >
                                                                                WA LUNAS
                                                                            </a>
                                                                        )}

                                                                        {statusTampil === 'DITOLAK' && waNumber && (
                                                                            <a
                                                                                href={`https://wa.me/${waNumber}?text=${encodeURIComponent(waTolakText)}`}
                                                                                target="_blank"
                                                                                rel="noopener noreferrer"
                                                                                className="bg-bvred text-white font-bold border-2 border-bvblack px-2.5 py-1 shadow-[2px_2px_0_0_#111] hover:bg-bvblack text-xs uppercase"
                                                                            >
                                                                                💬 WA TOLAK
                                                                            </a>
                                                                        )}

                                                                        <button
                                                                            type="button"
                                                                            disabled={verifyingId === deleteLockKey}
                                                                            onClick={() => handleHapusPesanan(p)}
                                                                            title="Hapus pesanan dari list harian"
                                                                            className="bg-white text-bvred border-2 border-bvblack px-2 py-1 text-xs font-display hover:bg-bvred hover:text-white disabled:opacity-50"
                                                                        >
                                                                            🗑️
                                                                        </button>
                                                                    </div>
                                                                </td>
                                                            </tr>
                                                        );
                                                    })}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>
                    )}

                    {view === 'laporan' && (
                        <div className="space-y-6">
                            <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4 border-b-4 border-bvblack pb-4">
                                <h2 className="text-4xl font-display uppercase">LAPORAN</h2>

                                <div className="flex flex-wrap gap-3 w-full md:w-auto">
                                    <select value={filterBulan} onChange={e => setFilterBulan(e.target.value)} className="bg-white border-4 border-bvblack px-4 py-2 font-bold focus:outline-none shadow-[2px_2px_0_0_#111]">
                                        <option value="semua">Semua Bulan</option>
                                        <option value="1">Januari</option>
                                        <option value="2">Februari</option>
                                        <option value="3">Maret</option>
                                        <option value="4">April</option>
                                        <option value="5">Mei</option>
                                        <option value="6">Juni</option>
                                        <option value="7">Juli</option>
                                        <option value="8">Agustus</option>
                                        <option value="9">September</option>
                                        <option value="10">Oktober</option>
                                        <option value="11">November</option>
                                        <option value="12">Desember</option>
                                    </select>

                                    <select value={filterTahun} onChange={e => setFilterTahun(e.target.value)} className="bg-white border-4 border-bvblack px-4 py-2 font-bold focus:outline-none shadow-[2px_2px_0_0_#111]">
                                        <option value="semua">Semua Tahun</option>
                                        {availableYears.map(yr => (
                                            <option key={yr} value={yr}>{yr}</option>
                                        ))}
                                    </select>

                                    <button onClick={cetakPDF} className="bg-bvred text-white px-6 py-2 font-display uppercase hover:bg-bvblack transition-colors shadow-[4px_4px_0_0_#111]">🖨️ CETAK PDF</button>
                                    <button onClick={downloadCSV} className="bg-bvblack text-white px-6 py-2 font-display uppercase hover:bg-bvred transition-colors shadow-[4px_4px_0_0_#111]">💾 UNDUH CSV</button>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                                <div className="bg-white p-6 border-4 border-bvblack shadow-brutal flex justify-between items-center">
                                    <div>
                                        <p className="font-bold uppercase text-gray-500">Omset Terfilter</p>
                                        <h3 className="text-4xl font-display text-bvred mt-1">Rp{laporanTotalOmset.toLocaleString('id-ID')}</h3>
                                    </div>
                                    <div className="text-5xl">💰</div>
                                </div>
                                <div className="bg-white p-6 border-4 border-bvblack shadow-brutal flex justify-between items-center">
                                    <div>
                                        <p className="font-bold uppercase text-gray-500">Transaksi Terfilter</p>
                                        <h3 className="text-4xl font-display text-bvblack mt-1">{pesananLaporanFiltered.length} Pesanan</h3>
                                    </div>
                                    <div className="text-5xl">📝</div>
                                </div>
                            </div>

                            <div className="bg-white border-4 border-bvblack shadow-brutal overflow-hidden mt-6">
                                <table className="w-full text-left font-bold text-sm whitespace-nowrap">
                                    <thead className="bg-bvyellow border-b-4 border-bvblack font-display uppercase">
                                        <tr><th className="px-6 py-4">Tanggal</th><th className="px-6 py-4">Jumlah Transaksi</th><th className="px-6 py-4">Omset Harian</th></tr>
                                    </thead>
                                    <tbody className="divide-y-2 divide-bvblack">
                                        {Object.entries(laporanGroupedHarian).length === 0 ? (
                                            <tr><td colSpan="3" className="px-6 py-8 text-center text-gray-500">Tidak ada data di periode ini.</td></tr>
                                        ) : (
                                            Object.entries(laporanGroupedHarian).map(([tgl, stat]) => (
                                                <tr key={tgl} className="hover:bg-gray-100">
                                                    <td className="px-6 py-4">{tgl}</td>
                                                    <td className="px-6 py-4">{stat.count} Pesanan</td>
                                                    <td className="px-6 py-4 text-bvred text-lg">Rp{stat.subtotal.toLocaleString('id-ID')}</td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {view === 'foods' && (
                        <div className="space-y-6">
                            <h2 className="text-4xl font-display uppercase border-b-4 border-bvblack pb-2">MANAJEMEN MENU</h2>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
                                {menuData.map(menu => (
                                    <div key={menu.ID} className="bg-white border-4 border-bvblack shadow-brutal p-4 flex flex-col justify-between">
                                        <div className="w-full h-48 border-4 border-bvblack mb-4 relative bg-bvcream overflow-hidden">
                                            <img
                                                src={menu.Gambar ? formatImg(menu.Gambar) : 'https://placehold.co/400x300'}
                                                referrerPolicy="no-referrer"
                                                className="w-full h-full object-cover grayscale-[20%]"
                                                alt={menu.Nama}
                                            />
                                            <div className="absolute top-2 right-2 flex gap-2">
                                                <button onClick={() => openEditModal(menu)} className="bg-bvyellow border-2 border-bvblack p-2 hover:bg-white">✏️</button>
                                                <button onClick={() => hapusMenu(menu.ID)} className="bg-bvred border-2 border-bvblack p-2 hover:bg-bvblack text-white">🗑️</button>
                                            </div>
                                        </div>
                                        <h3 className="font-display text-xl uppercase leading-tight mb-2">{menu.Nama}</h3>
                                        <p className="font-bold text-bvred text-xl mb-4">
                                            Rp{(parseInt(menu.Harga, 10) || 0).toLocaleString('id-ID')}
                                        </p>
                                        <div className="mt-auto bg-bvcream border-4 border-bvblack p-2 flex items-center">
                                            <span className="font-bold mr-2">STOK:</span>
                                            <input
                                                key={`${menu.ID}-${menu.Stok}`}
                                                type="number"
                                                min="0"
                                                defaultValue={menu.Stok}
                                                onBlur={async (e) => {
                                                    const val = parseInt(e.target.value, 10);
                                                    if (Number.isNaN(val) || val < 0) {
                                                        e.target.value = menu.Stok;
                                                        return;
                                                    }
                                                    if (String(val) === String(menu.Stok)) return;
                                                    try {
                                                        const res = await fetch('/api/gas', {
                                                            method: 'POST',
                                                            headers: { 'Content-Type': 'application/json' },
                                                            body: JSON.stringify({ action: 'updateStok', id: menu.ID, stokBaru: val, token })
                                                        });
                                                        const data = await res.json();
                                                        if (data.unauthorized) { forceLogout('Sesi berakhir.'); return; }
                                                        if (data.result !== 'success') {
                                                            alert(data.message || 'Gagal memperbarui stok.');
                                                        }
                                                        await fetchData(token, { silent: true });
                                                    } catch {
                                                        alert('Koneksi gagal saat memperbarui stok.');
                                                        e.target.value = menu.Stok;
                                                    }
                                                }}
                                                className="w-full bg-transparent font-bold text-lg focus:outline-none"
                                            />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            </main>

            {/* Modal Tambah/Edit Menu */}
            {showModal && (
                <div className="fixed inset-0 bg-bvblack/70 z-50 flex items-center justify-center p-4">
                    <div className="bg-white border-4 border-bvblack shadow-brutal-lg p-6 w-full max-w-md">
                        <h3 className="text-3xl font-display uppercase mb-6">{editId ? 'EDIT MENU' : 'MENU BARU'}</h3>
                        <form onSubmit={simpanMenu} className="space-y-4 font-bold">
                            <input type="text" required placeholder="NAMA MENU" value={formMenu.nama} onChange={e => setFormMenu({ ...formMenu, nama: e.target.value })} className="w-full border-4 border-bvblack p-3 bg-bvcream focus:bg-white outline-none" />
                            <input type="text" required placeholder="DESKRIPSI" value={formMenu.deskripsi} onChange={e => setFormMenu({ ...formMenu, deskripsi: e.target.value })} className="w-full border-4 border-bvblack p-3 bg-bvcream focus:bg-white outline-none" />
                            <div className="flex gap-4">
                                <input type="number" min="0" required placeholder="HARGA" value={formMenu.harga} onChange={e => setFormMenu({ ...formMenu, harga: e.target.value })} className="w-full border-4 border-bvblack p-3 bg-bvcream focus:bg-white outline-none" />
                                <input type="number" min="0" required placeholder="STOK" value={formMenu.stok} onChange={e => setFormMenu({ ...formMenu, stok: e.target.value })} className="w-full border-4 border-bvblack p-3 bg-bvcream focus:bg-white outline-none" />
                            </div>
                            <input type="text" placeholder="URL GAMBAR (Postimg.cc / GDrive)" value={formMenu.gambar} onChange={e => setFormMenu({ ...formMenu, gambar: e.target.value })} className="w-full border-4 border-bvblack p-3 bg-bvcream focus:bg-white outline-none" />

                            <div className="flex gap-4 mt-6">
                                <button type="button" onClick={() => setShowModal(false)} className="flex-1 border-4 border-bvblack p-3 hover:bg-bvcream">BATAL</button>
                                <button type="submit" disabled={isSaving} className="flex-1 bg-bvred text-white border-4 border-bvblack p-3 font-display uppercase hover:bg-bvblack disabled:opacity-50">
                                    {isSaving ? 'MENYIMPAN...' : 'SIMPAN'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Modal Ganti Kata Sandi */}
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

            {/* Modal Preview Bukti Pembayaran + Verifikasi Langsung */}
            {selectedBukti && (
                <div
                    className="fixed inset-0 bg-bvblack/80 z-50 flex items-center justify-center p-4"
                    onClick={() => setSelectedBukti(null)}
                >
                    <div
                        className="bg-white border-4 border-bvblack shadow-brutal-lg p-6 w-full max-w-lg max-h-[90vh] flex flex-col"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex justify-between items-start border-b-4 border-bvblack pb-3 mb-4 gap-3">
                            <div className="flex-1">
                                <h3 className="text-2xl font-display uppercase leading-tight">{selectedBukti.nama}</h3>
                                <p className="text-sm font-bold text-gray-600 mt-1">
                                    {selectedBukti.orderId ? `${selectedBukti.orderId} • ` : ''}Kloter {selectedBukti.kloter} • Harus Bayar: <span className="text-bvred text-base">Rp{selectedBukti.total.toLocaleString('id-ID')}</span>
                                </p>
                                <p className="text-xs font-bold text-bvblack bg-bvcream border-2 border-bvblack px-2 py-1 mt-2">
                                    📦 {selectedBukti.detail || '-'}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setSelectedBukti(null)}
                                className="bg-bvred text-white border-2 border-bvblack px-3 py-1 font-display hover:bg-bvblack shrink-0"
                            >
                                X
                            </button>
                        </div>

                        <div className="flex-1 overflow-y-auto bg-bvcream border-4 border-bvblack p-2 flex items-center justify-center min-h-[200px]">
                            {!buktiGagalLoad && currentBuktiSrc ? (
                                <img
                                    src={currentBuktiSrc}
                                    alt={`Bukti Bayar ${selectedBukti.nama}`}
                                    referrerPolicy="no-referrer"
                                    onError={() => {
                                        if (buktiSrcIndex < buktiCandidates.length - 1) {
                                            setBuktiSrcIndex(prev => prev + 1);
                                        } else {
                                            setBuktiGagalLoad(true);
                                        }
                                    }}
                                    className="max-h-[48vh] object-contain bg-white"
                                />
                            ) : (
                                <div className="text-center p-4 space-y-3">
                                    <p className="text-xs font-bold text-gray-700">
                                        Pratinjau gambar Google Drive gagal dimuat di browser ini.
                                    </p>
                                    <button
                                        type="button"
                                        onClick={() => { setBuktiSrcIndex(0); setBuktiGagalLoad(false); }}
                                        className="bg-bvyellow border-2 border-bvblack px-3 py-1.5 text-xs font-display uppercase"
                                    >
                                        🔄 MUAT ULANG GAMBAR
                                    </button>
                                </div>
                            )}
                        </div>

                        {(selectedBukti.status === 'MENUNGGU_VERIFIKASI' || selectedBukti.status === 'MENUNGGU_BAYAR') && selectedBukti.orderId && (
                            <div className="mt-4 flex gap-3">
                                <button
                                    type="button"
                                    disabled={verifyingId === selectedBukti.orderId}
                                    onClick={() => handleVerifikasi(selectedBukti.orderId, 'BERHASIL')}
                                    className="flex-1 bg-green-500 text-white border-4 border-bvblack py-3 font-display uppercase text-sm shadow-[3px_3px_0_0_#111] hover:bg-green-600 disabled:opacity-50 transition-colors"
                                >
                                    {verifyingId === selectedBukti.orderId ? 'MEMPROSES...' : '✓ TERIMA LUNAS'}
                                </button>
                                <button
                                    type="button"
                                    disabled={verifyingId === selectedBukti.orderId}
                                    onClick={() => handleVerifikasi(selectedBukti.orderId, 'DITOLAK')}
                                    className="flex-1 bg-bvred text-white border-4 border-bvblack py-3 font-display uppercase text-sm shadow-[3px_3px_0_0_#111] hover:bg-bvblack disabled:opacity-50 transition-colors"
                                >
                                    {verifyingId === selectedBukti.orderId ? 'MEMPROSES...' : '✕ TOLAK & RESTOCK'}
                                </button>
                            </div>
                        )}

                        <div className="mt-3 flex gap-3">
                            {buktiFullUrl && (
                                <a
                                    href={buktiFullUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="flex-1 bg-bvyellow text-bvblack border-4 border-bvblack py-2.5 text-center font-display uppercase text-sm shadow-[3px_3px_0_0_#111] hover:bg-bvblack hover:text-white transition-colors"
                                >
                                    BUKA DI GOOGLE DRIVE ↗
                                </a>
                            )}
                            <button
                                type="button"
                                onClick={() => setSelectedBukti(null)}
                                className="px-6 bg-white border-4 border-bvblack py-2.5 font-display uppercase text-sm hover:bg-bvcream"
                            >
                                TUTUP
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}