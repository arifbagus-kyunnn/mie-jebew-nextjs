"use client";
import { useState, useEffect, useCallback } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';

export default function HalamanBayar() {
    const params = useParams();
    const orderId = params.orderId;

    const [order, setOrder] = useState(null);
    const [loading, setLoading] = useState(true);
    const [errorMsg, setErrorMsg] = useState('');
    const [sisaDetik, setSisaDetik] = useState(null);

    // Upload Bukti States
    const [buktiBase64, setBuktiBase64] = useState('');
    const [buktiPreview, setBuktiPreview] = useState('');
    const [isCompressing, setIsCompressing] = useState(false);
    const [isUploading, setIsUploading] = useState(false);

    const fetchOrder = useCallback(async () => {
        if (!orderId) return;
        try {
            const res = await fetch(`/api/gas?action=getOrderById&orderId=${orderId}`);
            const data = await res.json();
            if (data.result === 'success') {
                setOrder(data.data);
                setErrorMsg('');
            } else {
                setErrorMsg(data.message || 'Pesanan tidak ditemukan.');
            }
        } catch (err) {
            setErrorMsg('Gagal memuat data pesanan.');
        }
        setLoading(false);
    }, [orderId]);

    useEffect(() => {
        fetchOrder();
    }, [fetchOrder]);

    // Countdown Timer Berbasis Server ExpiredAt
    useEffect(() => {
        if (!order || order.Status !== 'MENUNGGU_BAYAR' || !order.ExpiredAt) return;

        const hitungSisa = () => {
            const diff = Math.floor((new Date(order.ExpiredAt).getTime() - Date.now()) / 1000);
            if (diff <= 0) {
                setSisaDetik(0);
                fetchOrder(); // Trigger lazy-expiry ke server untuk restock
                return false;
            }
            setSisaDetik(diff);
            return true;
        };

        if (!hitungSisa()) return;
        const timer = setInterval(() => {
            if (!hitungSisa()) clearInterval(timer);
        }, 1000);

        return () => clearInterval(timer);
    }, [order, fetchOrder]);

    // Auto-polling tiap 15 detik saat menunggu verifikasi admin
    useEffect(() => {
        if (!order || order.Status !== 'MENUNGGU_VERIFIKASI') return;
        const poller = setInterval(fetchOrder, 15000);
        return () => clearInterval(poller);
    }, [order, fetchOrder]);

    const formatTimer = (detik) => {
        if (detik === null) return '--:--';
        const m = Math.floor(detik / 60).toString().padStart(2, '0');
        const s = (detik % 60).toString().padStart(2, '0');
        return `${m}:${s}`;
    };

    const handlePilihGambar = (e) => {
        const file = e.target.files[0];
        if (!file) return;
        if (!file.type.startsWith('image/')) {
            alert('Mohon unggah file gambar (JPG/PNG).');
            e.target.value = '';
            return;
        }

        setIsCompressing(true);
        const reader = new FileReader();
        reader.onerror = () => { alert('Gagal membaca file.'); setIsCompressing(false); };
        reader.onload = (event) => {
            const img = new Image();
            img.onerror = () => { alert('Format gambar tidak didukung browser.'); setIsCompressing(false); };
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
        if (!buktiBase64) return;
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
                await fetchOrder();
            } else {
                alert(data.message || 'Gagal mengunggah bukti.');
                await fetchOrder();
            }
        } catch (err) {
            alert('Koneksi bermasalah. Coba lagi.');
        }
        setIsUploading(false);
    };

    if (loading) {
        return <div className="min-h-screen bg-bvcream flex items-center justify-center font-display text-2xl uppercase animate-pulse">MEMUAT TAGIHAN...</div>;
    }

    if (errorMsg || !order) {
        return (
            <div className="min-h-screen bg-bvcream flex items-center justify-center p-4">
                <div className="bg-white border-4 border-bvblack shadow-brutal p-8 max-w-md w-full text-center space-y-4">
                    <h1 className="text-3xl font-display uppercase text-bvred">TIDAK DITEMUKAN</h1>
                    <p className="font-bold">{errorMsg}</p>
                    <Link href="/" className="inline-block bg-bvblack text-white px-6 py-3 font-display uppercase border-4 border-bvblack">KEMBALI KE MENU</Link>
                </div>
            </div>
        );
    }

    const totalRp = parseInt(order.TotalHarga || 0).toLocaleString('id-ID');
    const waKonfirmasi = `Halo admin Mie Jebew, saya sudah bayar QRIS untuk pesanan:\n\nID: *${order.OrderID}*\nNama: ${order.NamaPemesan}\nKloter: ${order.Kloter}\nMenu: ${order.DetailPesanan}\nTotal: Rp${totalRp}\n\nMohon diverifikasi ya!`;

    return (
        <div className="min-h-screen bg-bvcream py-10 px-4">
            <div className="max-w-xl mx-auto space-y-6">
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
                            {order.Status.replace('_', ' ')}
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

                {/* STATE 1: MENUNGGU BAYAR (TIMER + QRIS + UPLOAD) */}
                {order.Status === 'MENUNGGU_BAYAR' && (
                    <div className="bg-bvyellow border-4 border-bvblack shadow-brutal p-6 space-y-6">
                        <div className="bg-bvblack text-white p-4 text-center border-4 border-bvblack">
                            <p className="text-xs font-bold uppercase tracking-widest">SISA WAKTU PEMBAYARAN</p>
                            <p className="text-5xl font-display text-bvyellow mt-1">{formatTimer(sisaDetik)}</p>
                            <p className="text-xs mt-1 text-gray-300">Pesanan otomatis batal & stok dikembalikan jika waktu habis.</p>
                        </div>

                        <div className="bg-white border-4 border-bvblack p-4 text-center space-y-3">
                            <p className="font-display text-lg uppercase">SCAN QRIS MIE JEBEW</p>
                            <img src="/qris.jpg" alt="QRIS Mie Jebew" className="w-64 max-w-full mx-auto border-2 border-bvblack" />
                            <p className="text-xs font-bold text-gray-600">Masukkan nominal tepat <span className="text-bvred text-sm">Rp{totalRp}</span></p>
                            <a href="/qris.jpg" download="QRIS-Mie-Jebew.jpg" className="inline-block bg-bvcream border-2 border-bvblack px-4 py-2 text-xs font-display uppercase hover:bg-bvblack hover:text-white transition-colors">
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
                                    onChange={handlePilihGambar}
                                    className="w-full bg-white border-4 border-bvblack p-2 font-bold text-sm file:mr-3 file:py-2 file:px-4 file:border-2 file:border-bvblack file:bg-bvblack file:text-white file:font-display file:uppercase cursor-pointer"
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
                                disabled={!buktiBase64 || isCompressing || isUploading}
                                className="w-full bg-bvred text-white border-4 border-bvblack py-4 font-display text-xl uppercase shadow-[4px_4px_0_0_#111] hover:bg-bvblack disabled:opacity-50 transition-colors"
                            >
                                {isUploading ? 'MENGIRIM BUKTI...' : 'KONFIRMASI SUDAH BAYAR'}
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
                        <div className="flex flex-col sm:flex-row gap-3 pt-2">
                            <button onClick={fetchOrder} className="flex-1 bg-bvyellow border-4 border-bvblack py-3 font-display uppercase text-sm shadow-[3px_3px_0_0_#111]">
                                🔄 CEK STATUS
                            </button>
                            <a
                                href={`https://wa.me/6287759388358?text=${encodeURIComponent(waKonfirmasi)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex-1 bg-[#25D366] text-white border-4 border-bvblack py-3 font-display uppercase text-sm shadow-[3px_3px_0_0_#111]"
                            >
                                💬 KABARI ADMIN VIA WA
                            </a>
                        </div>
                    </div>
                )}

                {/* STATE 3: BERHASIL (LUNAS) */}
                {order.Status === 'BERHASIL' && (
                    <div className="bg-green-300 border-4 border-bvblack shadow-brutal p-6 text-center space-y-4">
                        <div className="text-5xl">✅</div>
                        <h2 className="text-3xl font-display uppercase">PEMBAYARAN BERHASIL!</h2>
                        <p className="font-bold text-sm">
                            Pesanan Anda telah terverifikasi lunas dan masuk daftar antar Kurir untuk <strong>Kloter {order.Kloter}</strong>.
                        </p>
                        <Link href="/" className="inline-block bg-bvblack text-white border-4 border-bvblack px-6 py-3 font-display uppercase text-sm shadow-[3px_3px_0_0_#111]">
                            PESAN LAGI
                        </Link>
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
                                ? 'Batas waktu 15 menit telah terlewati. Pesanan dibatalkan otomatis dan stok telah dikembalikan.'
                                : 'Bukti pembayaran tidak valid atau nominal tidak sesuai. Stok telah dikembalikan. Silakan hubungi admin jika ada kekeliruan.'}
                        </p>
                        <Link href="/" className="inline-block bg-bvred text-white border-4 border-bvblack px-6 py-3 font-display uppercase text-sm shadow-[3px_3px_0_0_#111]">
                            BUAT PESANAN BARU
                        </Link>
                    </div>
                )}
            </div>
        </div>
    );
}