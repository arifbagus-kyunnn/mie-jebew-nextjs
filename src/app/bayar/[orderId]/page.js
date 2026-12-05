"use client";
import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';

const ADMIN_WA_NUMBER = '6287759388358';
const BATAS_MENIT_BAYAR = 5;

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

const getBuktiCandidates = (serverUrl, localPreview) => {
    const list = [];
    if (localPreview) list.push(localPreview);

    const driveId = extractDriveId(serverUrl);
    if (driveId) {
        list.push(`https://drive.google.com/thumbnail?id=${driveId}&sz=w1000`);
        list.push(`https://lh3.googleusercontent.com/d/${driveId}=w1000`);
    }
    if (serverUrl) list.push(serverUrl);

    return [...new Set(list)];
};

export default function HalamanBayar() {
    const params = useParams();
    const orderId = params?.orderId ? String(params.orderId) : '';

    const [order, setOrder] = useState(null);
    const [loading, setLoading] = useState(true);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [errorMsg, setErrorMsg] = useState('');
    const [syncWarning, setSyncWarning] = useState('');
    const [sisaDetik, setSisaDetik] = useState(null);

    // Upload Bukti States
    const [buktiBase64, setBuktiBase64] = useState('');
    const [buktiPreview, setBuktiPreview] = useState('');
    const [uploadedPreview, setUploadedPreview] = useState('');
    const [buktiSrcIndex, setBuktiSrcIndex] = useState(0);
    const [buktiGagalLoad, setBuktiGagalLoad] = useState(false);
    const [isCompressing, setIsCompressing] = useState(false);
    const [isUploading, setIsUploading] = useState(false);

    // Penanda apakah data pesanan sudah pernah termuat agar polling gagal tidak menimpa UI
    const hasLoadedOrderRef = useRef(false);

    const fetchOrder = useCallback(async (isManual = false) => {
        if (!orderId) {
            setErrorMsg('ID pesanan tidak valid.');
            setLoading(false);
            return null;
        }
        if (isManual) setIsRefreshing(true);

        try {
            const res = await fetch(`/api/gas?action=getOrderById&orderId=${encodeURIComponent(orderId)}`);
            const data = await res.json();
            if (data.result === 'success' && data.data) {
                hasLoadedOrderRef.current = true;
                setOrder(data.data);
                setErrorMsg('');
                setSyncWarning('');

                const sudahTuntas =
                    data.data.Status === 'GAGAL' ||
                    data.data.Status === 'DITOLAK' ||
                    (data.data.Status === 'BERHASIL' && data.data.StatusPengiriman === 'SELESAI');

                if (sudahTuntas && localStorage.getItem('mieJebewLastOrder') === orderId) {
                    localStorage.removeItem('mieJebewLastOrder');
                }
                return data.data;
            } else {
                const msg = data.message || 'Pesanan tidak ditemukan.';
                if (!hasLoadedOrderRef.current) setErrorMsg(msg);
                else setSyncWarning(msg);
                return null;
            }
        } catch {
            if (!hasLoadedOrderRef.current) {
                setErrorMsg('Gagal memuat data pesanan. Periksa koneksi internet Anda.');
            } else {
                setSyncWarning('Koneksi sempat terputus. Status akan disinkronkan ulang otomatis...');
            }
            return null;
        } finally {
            setLoading(false);
            if (isManual) setIsRefreshing(false);
        }
    }, [orderId]);

    useEffect(() => {
        hasLoadedOrderRef.current = false;
        fetchOrder();
    }, [fetchOrder]);

    const orderStatus = order?.Status || '';
    const orderExpiredAt = order?.ExpiredAt || '';
    const orderShippingStatus = order?.StatusPengiriman || '';
    const buktiUrlServer = order?.BuktiBayar || '';

    // Reset fallback gambar jika sumber bukti berubah
    useEffect(() => {
        setBuktiSrcIndex(0);
        setBuktiGagalLoad(false);
    }, [buktiUrlServer, uploadedPreview]);

    // Countdown Timer Berbasis Server ExpiredAt + Retry Berantai (Maks 3x)
    useEffect(() => {
        if (orderStatus !== 'MENUNGGU_BAYAR' || !orderExpiredAt) return;

        const targetMs = new Date(orderExpiredAt).getTime();
        if (isNaN(targetMs)) return;

        let cancelled = false;
        let intervalId = null;
        let retryTimeout = null;
        let retryCount = 0;

        const jadwalkanSyncExpiry = () => {
            if (cancelled || retryCount >= 3) return;
            retryCount += 1;
            const delay = retryCount === 1 ? 1500 : 5000;
            retryTimeout = setTimeout(async () => {
                if (cancelled) return;
                const latest = await fetchOrder();
                if (!cancelled && latest?.Status === 'MENUNGGU_BAYAR') {
                    jadwalkanSyncExpiry();
                }
            }, delay);
        };

        const cekWaktu = () => {
            const diff = Math.floor((targetMs - Date.now()) / 1000);
            if (diff <= 0) {
                setSisaDetik(0);
                if (intervalId) clearInterval(intervalId);
                jadwalkanSyncExpiry();
                return false;
            }
            setSisaDetik(diff);
            return true;
        };

        if (cekWaktu()) {
            intervalId = setInterval(cekWaktu, 1000);
        }

        return () => {
            cancelled = true;
            if (intervalId) clearInterval(intervalId);
            if (retryTimeout) clearTimeout(retryTimeout);
        };
    }, [orderStatus, orderExpiredAt, fetchOrder]);

    // Auto-polling tiap 15 detik selama menunggu verifikasi atau masih dalam pengiriman
    useEffect(() => {
        const perluPolling =
            orderStatus === 'MENUNGGU_VERIFIKASI' ||
            (orderStatus === 'BERHASIL' && orderShippingStatus !== 'SELESAI');
        if (!perluPolling) return;

        const poller = setInterval(() => {
            fetchOrder();
        }, 15000);
        return () => clearInterval(poller);
    }, [orderStatus, orderShippingStatus, fetchOrder]);

    const formatTimer = (detik) => {
        if (detik === null) return '--:--';
        const m = Math.floor(detik / 60).toString().padStart(2, '0');
        const s = (detik % 60).toString().padStart(2, '0');
        return `${m}:${s}`;
    };

    const handlePilihGambar = (e) => {
        const inputEl = e.target;
        const file = inputEl.files[0];
        if (!file) {
            setBuktiBase64('');
            setBuktiPreview('');
            return;
        }
        if (!file.type.startsWith('image/')) {
            alert('Mohon unggah file gambar (JPG/PNG).');
            inputEl.value = '';
            setBuktiBase64('');
            setBuktiPreview('');
            return;
        }

        setIsCompressing(true);
        const reader = new FileReader();
        reader.onerror = () => {
            alert('Gagal membaca file gambar.');
            inputEl.value = '';
            setBuktiBase64('');
            setBuktiPreview('');
            setIsCompressing(false);
        };
        reader.onload = (event) => {
            const img = new Image();
            img.onerror = () => {
                alert('Format gambar tidak didukung browser. Gunakan JPG/PNG.');
                inputEl.value = '';
                setBuktiBase64('');
                setBuktiPreview('');
                setIsCompressing(false);
            };
            img.onload = () => {
                const canvas = document.createElement('canvas');
                const MAX_WIDTH = 800;
                const scale = img.width > MAX_WIDTH ? MAX_WIDTH / img.width : 1;
                canvas.width = img.width * scale;
                canvas.height = img.height * scale;
                canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);

                const dataUrl = canvas.toDataURL('image/jpeg', 0.7);
                setBuktiPreview(dataUrl);
                setBuktiBase64(dataUrl.split(',')[1]);
                setIsCompressing(false);
            };
            img.src = event.target.result;
        };
        reader.readAsDataURL(file);
    };

    const handleKirimBukti = async (e) => {
        e.preventDefault();
        if (!buktiBase64 || sisaDetik === 0 || isUploading) return;

        setIsUploading(true);
        try {
            const res = await fetch('/api/gas', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'uploadBukti',
                    orderId,
                    buktiBase64
                })
            });
            const data = await res.json();
            if (data.result === 'success') {
                setUploadedPreview(buktiPreview); // Tampilkan preview lokal instan sambil menunggu CDN Drive
                setBuktiBase64('');
                setBuktiPreview('');
                await fetchOrder();
            } else {
                alert(data.message || 'Gagal mengunggah bukti.');
                await fetchOrder();
            }
        } catch {
            alert('Koneksi bermasalah. Coba lagi.');
        }
        setIsUploading(false);
    };

    if (loading) {
        return (
            <div className="min-h-screen bg-bvcream flex items-center justify-center font-display text-2xl uppercase animate-pulse">
                MEMUAT TAGIHAN...
            </div>
        );
    }

    if (!order) {
        return (
            <div className="min-h-screen bg-bvcream flex items-center justify-center p-4">
                <div className="bg-white border-4 border-bvblack shadow-brutal p-8 max-w-md w-full text-center space-y-4">
                    <h1 className="text-3xl font-display uppercase text-bvred">TIDAK DITEMUKAN</h1>
                    <p className="font-bold">{errorMsg || 'Pesanan tidak ditemukan.'}</p>
                    <Link href="/" className="inline-block bg-bvblack text-white px-6 py-3 font-display uppercase border-4 border-bvblack hover:bg-bvred transition-colors">
                        KEMBALI KE MENU
                    </Link>
                </div>
            </div>
        );
    }

    const totalRp = (parseInt(order.TotalHarga, 10) || 0).toLocaleString('id-ID');
    const statusLabel = (order.Status || 'MENUNGGU_BAYAR').replace(/_/g, ' ');
    const waKonfirmasi = `Halo admin Mie Jebew, saya sudah bayar QRIS untuk pesanan:\n\nID: *${order.OrderID}*\nNama: ${order.NamaPemesan}\nKloter: ${order.Kloter}\nMenu: ${order.DetailPesanan}\nTotal: Rp${totalRp}\n\nMohon diverifikasi ya!`;

    const buktiCandidates = getBuktiCandidates(buktiUrlServer, uploadedPreview);
    const currentBuktiSrc = buktiCandidates[buktiSrcIndex] || '';
    const driveId = extractDriveId(buktiUrlServer);
    const buktiViewUrl = driveId
        ? `https://drive.google.com/file/d/${driveId}/view`
        : buktiUrlServer;

    return (
        <div className="min-h-screen bg-bvcream py-10 px-4">
            <div className="max-w-xl mx-auto space-y-6">
                {/* PERINGATAN KONEKSI SEMENTARA SAAT POLLING */}
                {syncWarning && (
                    <div className="bg-bvred text-white border-4 border-bvblack p-3 text-xs font-bold uppercase shadow-brutal flex items-center justify-between gap-3">
                        <span>⚠️ {syncWarning}</span>
                        <button
                            type="button"
                            disabled={isRefreshing}
                            onClick={() => fetchOrder(true)}
                            className="bg-white text-bvblack border-2 border-bvblack px-2.5 py-1 font-display shrink-0 disabled:opacity-50"
                        >
                            COBA LAGI
                        </button>
                    </div>
                )}

                {/* HEADER ORDER */}
                <div className="bg-white border-4 border-bvblack shadow-brutal p-6">
                    <div className="flex justify-between items-start gap-2 border-b-4 border-bvblack pb-4 mb-4">
                        <div>
                            <p className="text-xs font-bold text-gray-500 uppercase">ID PESANAN</p>
                            <h1 className="text-2xl font-display uppercase">{order.OrderID}</h1>
                        </div>
                        <span className={`px-3 py-1 border-2 border-bvblack font-display text-xs uppercase ${
                            order.Status === 'BERHASIL' ? 'bg-green-400 text-bvblack' :
                            order.Status === 'MENUNGGU_VERIFIKASI' ? 'bg-bvyellow text-bvblack' :
                            order.Status === 'MENUNGGU_BAYAR' ? 'bg-blue-300 text-bvblack' :
                            'bg-bvred text-white'
                        }`}>
                            {statusLabel}
                        </span>
                    </div>

                    <div className="space-y-2 text-sm font-bold">
                        <div className="flex justify-between"><span>Pemesan</span><span>{order.NamaPemesan}</span></div>
                        <div className="flex justify-between"><span>Kloter</span><span>{order.Kloter}</span></div>
                        <div className="flex justify-between gap-4"><span>Menu</span><span className="text-right">{order.DetailPesanan}</span></div>
                        <div className="flex justify-between items-center pt-3 border-t-2 border-bvblack text-xl font-display">
                            <span>TOTAL BAYAR</span>
                            <span className="text-bvred">Rp{totalRp}</span>
                        </div>
                    </div>
                </div>

                {/* STATE 1: MENUNGGU BAYAR (TIMER 5 MENIT + QRIS + UPLOAD) */}
                {order.Status === 'MENUNGGU_BAYAR' && (
                    <div className="bg-bvyellow border-4 border-bvblack shadow-brutal p-6 space-y-6">
                        <div className="bg-bvblack text-white p-4 text-center border-4 border-bvblack space-y-2">
                            <p className="text-xs font-bold uppercase tracking-widest">SISA WAKTU PEMBAYARAN</p>
                            <p className={`text-5xl font-display ${sisaDetik !== null && sisaDetik <= 60 ? 'text-bvred animate-pulse' : 'text-bvyellow'}`}>
                                {formatTimer(sisaDetik)}
                            </p>
                            <p className="text-xs text-gray-300">
                                {sisaDetik === 0
                                    ? 'Waktu habis. Sedang menyinkronkan status pesanan dengan server...'
                                    : `Batas pembayaran ${BATAS_MENIT_BAYAR} menit. Pesanan batal otomatis & stok dikembalikan jika waktu habis.`}
                            </p>
                            {sisaDetik === 0 && (
                                <button
                                    type="button"
                                    disabled={isRefreshing}
                                    onClick={() => fetchOrder(true)}
                                    className="mt-2 bg-bvyellow text-bvblack border-2 border-white px-4 py-1.5 text-xs font-display uppercase hover:bg-white transition-colors disabled:opacity-50"
                                >
                                    {isRefreshing ? 'MENGECEK...' : '🔄 CEK STATUS SEKARANG'}
                                </button>
                            )}
                        </div>

                        <div className="bg-white border-4 border-bvblack p-4 text-center space-y-3">
                            <p className="font-display text-lg uppercase">SCAN QRIS MIE JEBEW</p>
                            <img src="/qris.jpg" alt="QRIS Mie Jebew" className="w-64 max-w-full mx-auto border-2 border-bvblack" />
                            <p className="text-xs font-bold text-gray-600">
                                Masukkan nominal tepat <span className="text-bvred text-sm">Rp{totalRp}</span>
                            </p>
                            <a
                                href="/qris.jpg"
                                download="QRIS-Mie-Jebew.jpg"
                                className="inline-block bg-bvcream border-2 border-bvblack px-4 py-2 text-xs font-display uppercase hover:bg-bvblack hover:text-white transition-colors"
                            >
                                ⬇ SIMPAN GAMBAR QRIS
                            </a>
                        </div>

                        <form onSubmit={handleKirimBukti} className="space-y-4">
                            <div>
                                <label className="block font-display text-sm uppercase mb-2">UNGGAH BUKTI BAYAR QRIS</label>
                                <input
                                    type="file"
                                    accept="image/*"
                                    required
                                    disabled={sisaDetik === 0 || isUploading}
                                    onChange={handlePilihGambar}
                                    className="w-full bg-white border-4 border-bvblack p-2 font-bold text-sm file:mr-3 file:py-2 file:px-4 file:border-2 file:border-bvblack file:bg-bvblack file:text-white file:font-display file:uppercase cursor-pointer disabled:opacity-50"
                                />
                                {isCompressing && <p className="text-xs font-bold mt-2 animate-pulse">Mengompresi gambar...</p>}
                                {buktiPreview && (
                                    <div className="mt-3 bg-white border-4 border-bvblack p-2">
                                        <img src={buktiPreview} alt="Preview Bukti" className="max-h-48 mx-auto object-contain" />
                                    </div>
                                )}
                            </div>
                            <button
                                type="submit"
                                disabled={!buktiBase64 || isCompressing || isUploading || sisaDetik === 0}
                                className="w-full bg-bvred text-white border-4 border-bvblack py-4 font-display text-xl uppercase shadow-[4px_4px_0_0_#111] hover:bg-bvblack disabled:opacity-50 transition-colors"
                            >
                                {isUploading ? 'MENGIRIM BUKTI...' : sisaDetik === 0 ? 'WAKTU HABIS' : 'KONFIRMASI SUDAH BAYAR'}
                            </button>
                        </form>
                    </div>
                )}

                {/* STATE 2: MENUNGGU VERIFIKASI ADMIN */}
                {order.Status === 'MENUNGGU_VERIFIKASI' && (
                    <div className="bg-white border-4 border-bvblack shadow-brutal p-6 text-center space-y-4">
                        <div className="text-5xl">⏳</div>
                        <h2 className="text-2xl font-display uppercase">MENUNGGU VERIFIKASI ADMIN</h2>
                        <p className="text-sm font-bold text-gray-600">
                            Bukti pembayaran Anda sudah diterima dan stok sudah diamankan. Halaman ini otomatis memperbarui status setiap 15 detik.
                        </p>

                        {(currentBuktiSrc || buktiViewUrl) && (
                            <div className="bg-bvcream border-4 border-bvblack p-3 space-y-2">
                                <p className="text-xs font-display uppercase text-gray-600">BUKTI TERUNGGAH</p>
                                {!buktiGagalLoad && currentBuktiSrc ? (
                                    <img
                                        src={currentBuktiSrc}
                                        alt={`Bukti ${order.OrderID}`}
                                        referrerPolicy="no-referrer"
                                        onError={() => {
                                            if (buktiSrcIndex < buktiCandidates.length - 1) {
                                                setBuktiSrcIndex(prev => prev + 1);
                                            } else {
                                                setBuktiGagalLoad(true);
                                            }
                                        }}
                                        className="max-h-52 mx-auto object-contain border-2 border-bvblack bg-white"
                                    />
                                ) : (
                                    <div className="bg-white border-2 border-bvblack p-4 space-y-2">
                                        <p className="text-xs font-bold text-gray-700">
                                            ✓ Bukti berhasil tersimpan di server, namun pratinjau tidak dapat dimuat di browser ini.
                                        </p>
                                        <div className="flex justify-center gap-2 flex-wrap">
                                            <button
                                                type="button"
                                                onClick={() => { setBuktiSrcIndex(0); setBuktiGagalLoad(false); }}
                                                className="bg-bvyellow border-2 border-bvblack px-3 py-1 text-xs font-display uppercase"
                                            >
                                                🔄 MUAT ULANG GAMBAR
                                            </button>
                                            {buktiViewUrl && (
                                                <a
                                                    href={buktiViewUrl}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="bg-bvblack text-white border-2 border-bvblack px-3 py-1 text-xs font-display uppercase"
                                                >
                                                    BUKA BUKTI ↗
                                                </a>
                                            )}
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}

                        <div className="flex flex-col sm:flex-row gap-3 pt-2">
                            <button
                                type="button"
                                disabled={isRefreshing}
                                onClick={() => fetchOrder(true)}
                                className="flex-1 bg-bvyellow border-4 border-bvblack py-3 font-display uppercase text-sm shadow-[3px_3px_0_0_#111] hover:bg-bvblack hover:text-white transition-colors disabled:opacity-50"
                            >
                                {isRefreshing ? '⏳ MENGECEK...' : '🔄 CEK STATUS'}
                            </button>
                            <a
                                href={`https://wa.me/${ADMIN_WA_NUMBER}?text=${encodeURIComponent(waKonfirmasi)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex-1 bg-[#25D366] text-white border-4 border-bvblack py-3 font-display uppercase text-sm shadow-[3px_3px_0_0_#111] hover:bg-green-600 transition-colors"
                            >
                                💬 KABARI ADMIN VIA WA
                            </a>
                        </div>
                    </div>
                )}

                {/* STATE 3: BERHASIL (LUNAS) */}
                {order.Status === 'BERHASIL' && (
                    <div className="bg-green-300 border-4 border-bvblack shadow-brutal p-6 text-center space-y-4">
                        <div className="text-5xl">
                            {orderShippingStatus === 'SELESAI' ? '🎉' :
                             orderShippingStatus === 'DIKIRIM' ? '🛵' :
                             orderShippingStatus === 'DIKEMAS' ? '📦' : '✅'}
                        </div>
                        <h2 className="text-3xl font-display uppercase">
                            {orderShippingStatus === 'SELESAI' ? 'PESANAN SELESAI!' : 'PEMBAYARAN BERHASIL!'}
                        </h2>

                        <div className="bg-white border-4 border-bvblack p-3 font-display text-sm uppercase">
                            STATUS PENGIRIMAN:{' '}
                            <span className="text-bvred">
                                {orderShippingStatus === 'SELESAI' ? '✅ PESANAN TELAH SAMPAI' :
                                 orderShippingStatus === 'DIKIRIM' ? '🛵 KURIR MENUJU LOKASIMU' :
                                 orderShippingStatus === 'DIKEMAS' ? '📦 SUDAH DIKEMAS, MENUNGGU KURIR' :
                                 '🍳 SEDANG DISIAPKAN DI DAPUR'}
                            </span>
                        </div>

                        <p className="font-bold text-sm">
                            {orderShippingStatus === 'SELESAI'
                                ? 'Terima kasih sudah memesan Mie Jebew! Selamat menikmati.'
                                : <>Pesanan Anda telah terverifikasi lunas untuk <strong>Kloter {order.Kloter}</strong>. Status otomatis diperbarui setiap 15 detik.</>}
                        </p>

                        <div className="flex flex-col sm:flex-row justify-center gap-3 pt-1">
                            {orderShippingStatus !== 'SELESAI' && (
                                <button
                                    type="button"
                                    disabled={isRefreshing}
                                    onClick={() => fetchOrder(true)}
                                    className="bg-bvyellow text-bvblack border-4 border-bvblack px-6 py-3 font-display uppercase text-sm shadow-[3px_3px_0_0_#111] hover:bg-bvblack hover:text-white transition-colors disabled:opacity-50"
                                >
                                    {isRefreshing ? '⏳ MENGECEK...' : '🔄 CEK STATUS KIRIM'}
                                </button>
                            )}
                            <Link
                                href="/"
                                className="inline-block bg-bvblack text-white border-4 border-bvblack px-6 py-3 font-display uppercase text-sm shadow-[3px_3px_0_0_#111] hover:bg-bvred transition-colors"
                            >
                                PESAN LAGI
                            </Link>
                        </div>
                    </div>
                )}

                {/* STATE 4: GAGAL / DITOLAK */}
                {(order.Status === 'GAGAL' || order.Status === 'DITOLAK') && (
                    <div className="bg-white border-4 border-bvblack shadow-brutal p-6 text-center space-y-4">
                        <div className="text-5xl">❌</div>
                        <h2 className="text-2xl font-display uppercase text-bvred">
                            {order.Status === 'GAGAL' ? 'WAKTU PEMBAYARAN HABIS' : 'PEMBAYARAN DITOLAK'}
                        </h2>
                        <p className="text-sm font-bold text-gray-600">
                            {order.Status === 'GAGAL'
                                ? `Batas waktu ${BATAS_MENIT_BAYAR} menit telah terlewati. Pesanan dibatalkan otomatis dan stok telah dikembalikan.`
                                : 'Bukti pembayaran tidak valid atau nominal tidak sesuai. Stok telah dikembalikan. Silakan hubungi admin jika ada kekeliruan.'}
                        </p>
                        <Link
                            href="/"
                            className="inline-block bg-bvred text-white border-4 border-bvblack px-6 py-3 font-display uppercase text-sm shadow-[3px_3px_0_0_#111] hover:bg-bvblack transition-colors"
                        >
                            BUAT PESANAN BARU
                        </Link>
                    </div>
                )}
            </div>
        </div>
    );
}