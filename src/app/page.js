"use client";
import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

export default function Home() {
    const router = useRouter();

    // Catalog & Cart States
    const [menuProduk, setMenuProduk] = useState([]);
    const [cart, setCart] = useState([]);
    const [isCartLoaded, setIsCartLoaded] = useState(false);
    const [loading, setLoading] = useState(true);

    // Banner Pesanan Aktif (Resume QRIS & Lacak Pengiriman)
    const [activeOrder, setActiveOrder] = useState(null);

    // Form Checkout States
    const [nama, setNama] = useState('');
    const [noHp, setNoHp] = useState('');
    const [alamat, setAlamat] = useState('');
    const [kloter, setKloter] = useState('');
    const [statusPesan, setStatusPesan] = useState('');
    const [koordinat, setKoordinat] = useState('');
    const [isProcessing, setIsProcessing] = useState(false);

    // Waktu & Penguncian Kloter (null agar tidak berkedip sebelum jam lokal terbaca)
    const [jamSekarang, setJamSekarang] = useState(null);

    // Map States
    const [isMapOpen, setIsMapOpen] = useState(false);
    const [mapStatus, setMapStatus] = useState('');
    const [searchQuery, setSearchQuery] = useState('');
    const mapRef = useRef(null);
    const mapInstance = useRef(null);
    const markerInstance = useRef(null);
    const lastAutoAddressRef = useRef('');

    const sinkronkanMenuDanCart = (freshMenu) => {
        setMenuProduk(freshMenu);
        setCart(prev => prev
            .map(cartItem => {
                const terbaru = freshMenu.find(m => String(m.ID) === String(cartItem.ID));
                if (!terbaru) return null;
                const stokTersedia = parseInt(terbaru.Stok, 10) || 0;
                if (stokTersedia <= 0) return null;
                return {
                    ...terbaru,
                    qty: Math.min(Math.max(1, parseInt(cartItem.qty, 10) || 1), stokTersedia)
                };
            })
            .filter(Boolean)
        );
    };

    useEffect(() => {
        // 1. Penguncian kloter berdasarkan jam lokal
        const currentHour = new Date().getHours();
        setJamSekarang(currentHour);

        if (currentHour < 12) setKloter('Siang');
        else if (currentHour < 15) setKloter('Sore');
        else if (currentHour < 19) setKloter('Malam');
        else setKloter('');

        // 2. Muat keranjang dari localStorage secara aman
        try {
            const savedCart = JSON.parse(localStorage.getItem('mieJebewCart')) || [];
            if (Array.isArray(savedCart)) setCart(savedCart);
        } catch {
            localStorage.removeItem('mieJebewCart');
        }
        setIsCartLoaded(true);

        // 3. Ambil katalog menu
        fetch('/api/gas?action=getMenu')
            .then(res => res.json())
            .then(data => {
                if (data.result === 'success' && Array.isArray(data.data)) {
                    sinkronkanMenuDanCart(data.data);
                }
                setLoading(false);
            })
            .catch(() => setLoading(false));

        // 4. Cek apakah ada pesanan QRIS / pengiriman yang masih aktif
        const lastOrderId = localStorage.getItem('mieJebewLastOrder');
        if (lastOrderId) {
            fetch(`/api/gas?action=getOrderById&orderId=${encodeURIComponent(lastOrderId)}`)
                .then(res => res.json())
                .then(data => {
                    if (data.result === 'success' && data.data) {
                        const masihAktif =
                            data.data.Status === 'MENUNGGU_BAYAR' ||
                            data.data.Status === 'MENUNGGU_VERIFIKASI' ||
                            (data.data.Status === 'BERHASIL' && data.data.StatusPengiriman !== 'SELESAI');

                        if (masihAktif) {
                            setActiveOrder(data.data);
                        } else {
                            localStorage.removeItem('mieJebewLastOrder');
                        }
                    } else if (data.message === 'Pesanan tidak ditemukan') {
                        localStorage.removeItem('mieJebewLastOrder');
                    }
                })
                .catch(() => {});
        }
    }, []);

    // Simpan keranjang hanya setelah data awal selesai dibaca
    useEffect(() => {
        if (isCartLoaded) {
            localStorage.setItem('mieJebewCart', JSON.stringify(cart));
        }
    }, [cart, isCartLoaded]);

    // Cleanup instance Leaflet saat komponen dilepas
    useEffect(() => {
        return () => {
            if (mapInstance.current) {
                mapInstance.current.remove();
                mapInstance.current = null;
                markerInstance.current = null;
            }
        };
    }, []);

    const formatImg = (url) => {
        if (!url || url.trim() === "") return "";
        if (url.includes("drive.google.com/file/d/")) {
            const match = url.match(/\/d\/([a-zA-Z0-9_-]+)/);
            if (match && match[1]) return `https://drive.google.com/thumbnail?id=${match[1]}&sz=w800`;
        }
        return url.trim();
    };

    // --- LOGIKA KERANJANG ---
    const addToCart = (produk) => {
        const produkTerbaru = menuProduk.find(m => String(m.ID) === String(produk.ID)) || produk;
        const maksStok = parseInt(produkTerbaru.Stok, 10) || 0;

        if (maksStok <= 0) {
            alert(`Stok ${produkTerbaru.Nama} sudah habis.`);
            return;
        }

        const existing = cart.find(item => String(item.ID) === String(produkTerbaru.ID));
        if (existing && existing.qty >= maksStok) {
            alert(`Maksimal ${maksStok} porsi.`);
            return;
        }

        setCart(prev => {
            const itemAda = prev.find(item => String(item.ID) === String(produkTerbaru.ID));
            if (itemAda) {
                return prev.map(item =>
                    String(item.ID) === String(produkTerbaru.ID)
                        ? { ...produkTerbaru, qty: Math.min(item.qty + 1, maksStok) }
                        : item
                );
            }
            return [...prev, { ...produkTerbaru, qty: 1 }];
        });
    };

    const minCart = (id) => {
        setCart(prev => {
            const existing = prev.find(item => String(item.ID) === String(id));
            if (!existing) return prev;
            if (existing.qty > 1) {
                return prev.map(item => String(item.ID) === String(id) ? { ...item, qty: item.qty - 1 } : item);
            }
            return prev.filter(item => String(item.ID) !== String(id));
        });
    };

    const totalRupiah = cart.reduce((sum, item) => sum + ((parseInt(item.Harga, 10) || 0) * item.qty), 0);
    const totalItems = cart.reduce((sum, item) => sum + (parseInt(item.qty, 10) || 0), 0);

    // --- LOGIKA PETA (Leaflet, GPS, Search) ---
    const terjemahkanKoordinat = async (lat, lng) => {
        setKoordinat(`${lat},${lng}`);
        setMapStatus("Menerjemahkan nama jalan...");
        let hasilJalan = `Titik Koordinat: ${lat}, ${lng}`;

        try {
            const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}`);
            const data = await res.json();
            if (data.display_name) hasilJalan = data.display_name;
        } catch {
            // Fallback tetap menggunakan titik koordinat
        }

        setAlamat(prev => {
            let teksPatokan = "";
            if (prev.includes("[Patokan:")) {
                teksPatokan = "\n" + prev.substring(prev.indexOf("[Patokan:"));
            } else if (
                prev.trim() &&
                prev.trim() !== lastAutoAddressRef.current &&
                !prev.includes("Titik Koordinat:")
            ) {
                teksPatokan = "\n[Patokan: " + prev.trim() + "]";
            }
            lastAutoAddressRef.current = hasilJalan;
            return hasilJalan + teksPatokan;
        });

        setMapStatus("");
    };

    const handleGpsSaya = () => {
        if (!navigator.geolocation) {
            alert("Browser tidak mendukung GPS.");
            return;
        }
        setMapStatus("Sedang mencari lokasi GPS Anda...");
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                const lat = pos.coords.latitude;
                const lng = pos.coords.longitude;
                if (mapInstance.current && markerInstance.current) {
                    mapInstance.current.setView([lat, lng], 16);
                    markerInstance.current.setLatLng([lat, lng]);
                }
                terjemahkanKoordinat(lat, lng);
            },
            () => {
                setMapStatus("");
                alert("Akses lokasi ditolak atau tidak didukung.");
            }
        );
    };

    const handleBukaPeta = () => {
        if (mapInstance.current) return;
        setIsMapOpen(true);
        setTimeout(() => {
            if (typeof window === 'undefined' || !window.L) {
                setMapStatus("Peta sedang dimuat, klik tombol Buka Peta sekali lagi.");
                return;
            }
            if (mapRef.current && !mapInstance.current) {
                const map = window.L.map(mapRef.current).setView([0.5401, 123.0595], 14);
                window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(map);
                const mark = window.L.marker([0.5401, 123.0595], { draggable: true }).addTo(map);

                mark.on('dragend', () => terjemahkanKoordinat(mark.getLatLng().lat, mark.getLatLng().lng));
                map.on('click', (e) => {
                    mark.setLatLng(e.latlng);
                    terjemahkanKoordinat(e.latlng.lat, e.latlng.lng);
                });

                mapInstance.current = map;
                markerInstance.current = mark;
                handleGpsSaya();
            }
        }, 300);
    };

    const handleCariLokasi = async () => {
        if (!searchQuery.trim()) return;
        setMapStatus("Mencari area di Gorontalo...");
        try {
            const res = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(searchQuery + ', Gorontalo')}`);
            const data = await res.json();
            if (data && data.length > 0) {
                const lat = parseFloat(data[0].lat);
                const lng = parseFloat(data[0].lon);
                if (mapInstance.current && markerInstance.current) {
                    mapInstance.current.setView([lat, lng], 17);
                    markerInstance.current.setLatLng([lat, lng]);
                }
                await terjemahkanKoordinat(lat, lng);
            } else {
                alert(`Area "${searchQuery}" tidak ditemukan di Gorontalo.`);
                setMapStatus("");
            }
        } catch {
            alert("Gagal menghubungi server pencarian peta.");
            setMapStatus("");
        }
    };

    // --- LOGIKA CHECKOUT ---
    const handleCheckout = async (e) => {
        e.preventDefault();
        if (isProcessing || cart.length === 0) return;

        const jamSaatSubmit = new Date().getHours();
        setJamSekarang(jamSaatSubmit);

        if (jamSaatSubmit >= 19) {
            setKloter('');
            alert("Maaf, semua kloter pengiriman untuk hari ini sudah tutup!");
            return;
        }

        const kloterKadaluarsa =
            (kloter === 'Siang' && jamSaatSubmit >= 12) ||
            (kloter === 'Sore' && jamSaatSubmit >= 15);

        if (kloterKadaluarsa) {
            const kloterBerikutnya = jamSaatSubmit < 15 ? 'Sore' : 'Malam';
            setKloter(kloterBerikutnya);
            alert(`Maaf, Kloter ${kloter} sudah ditutup. Pilihan otomatis dipindahkan ke Kloter ${kloterBerikutnya}, silakan periksa lalu klik pesan kembali.`);
            return;
        }

        if (!kloter) {
            alert("Silakan pilih kloter pengiriman terlebih dahulu.");
            return;
        }

        if (!nama.trim() || !noHp.trim() || !alamat.trim()) {
            alert("Nama, nomor WhatsApp, dan alamat wajib diisi.");
            return;
        }

        const digitHp = noHp.replace(/\D/g, '');
        if (digitHp.length < 9 || digitHp.length > 15) {
            alert("Masukkan nomor WhatsApp yang valid (minimal 9 digit angka).");
            return;
        }

        setIsProcessing(true);
        setStatusPesan('Mengunci stok & membuat tagihan QRIS...');
        const detailStr = cart.map(item => `${item.qty}x ${item.Nama}`).join(", ");
        const alamatLengkap = koordinat
            ? `${alamat.trim()}\n📍 Maps: https://www.google.com/maps/search/?api=1&query=${koordinat}`
            : alamat.trim();

        try {
            const res = await fetch('/api/gas', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'checkout',
                    nama: nama.trim(),
                    noHp: noHp.trim(),
                    alamat: alamatLengkap,
                    kloter,
                    totalHarga: totalRupiah,
                    detailPesanan: detailStr,
                    items: cart
                })
            });
            const data = await res.json();

            if (data.result === 'success' && data.orderId) {
                localStorage.setItem('mieJebewLastOrder', data.orderId);
                setCart([]);
                router.push(`/bayar/${data.orderId}`);
            } else {
                setStatusPesan(data.message || 'Gagal membuat pesanan.');
                setIsProcessing(false);
                fetch('/api/gas?action=getMenu')
                    .then(r => r.json())
                    .then(menuRes => {
                        if (menuRes.result === 'success' && Array.isArray(menuRes.data)) {
                            sinkronkanMenuDanCart(menuRes.data);
                        }
                    })
                    .catch(() => {});
            }
        } catch {
            setStatusPesan('Gagal. Periksa koneksi internet Anda.');
            setIsProcessing(false);
        }
    };

    const dismissBanner = () => {
        setActiveOrder(null);
    };

    const getBannerInfo = (order) => {
        if (order.Status === 'MENUNGGU_BAYAR') {
            return {
                badge: '⏳ BELUM DIBAYAR',
                badgeClass: 'bg-bvred text-white',
                desc: 'Selesaikan pembayaran QRIS sebelum waktu habis agar stok tidak hangus.',
                cta: 'LANJUT BAYAR →'
            };
        }
        if (order.Status === 'MENUNGGU_VERIFIKASI') {
            return {
                badge: '🔍 SEDANG DIVERIFIKASI',
                badgeClass: 'bg-bvblack text-bvyellow',
                desc: 'Bukti transfer Anda sedang dicek oleh admin. Pantau statusnya di sini.',
                cta: 'CEK STATUS →'
            };
        }
        const statusKirim = order.StatusPengiriman || 'DIPROSES';
        const mapKirim = {
            DIPROSES: { badge: '🍳 SEDANG DIMASAK', desc: 'Pembayaran lunas! Pesanan Anda sedang disiapkan di dapur.' },
            DIKEMAS: { badge: '📦 SUDAH DIKEMAS', desc: 'Pesanan sudah siap dan menunggu diambil kurir.' },
            DIKIRIM: { badge: '🛵 SEDANG DIANTAR', desc: 'Kurir sedang menuju alamat tujuan Anda. Mohon standby ya!' }
        };
        const info = mapKirim[statusKirim] || mapKirim.DIPROSES;
        return {
            badge: info.badge,
            badgeClass: 'bg-green-400 text-bvblack',
            desc: info.desc,
            cta: 'LACAK PESANAN →'
        };
    };

    const bannerInfo = activeOrder ? getBannerInfo(activeOrder) : null;

    return (
        <>
            {/* NAVBAR */}
            <nav className="bg-bvcream border-b-4 border-bvblack fixed w-full z-50 top-0 transition-all">
                <div className="max-w-7xl mx-auto px-6 py-4 flex justify-between items-center">
                    <div className="flex items-center gap-3">
                        <div className="bg-bvred border-2 border-bvblack p-1.5 shadow-brutal transform -rotate-3">
                            <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"></path><path strokeLinecap="round" strokeLinejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"></path></svg>
                        </div>
                        <h1 className="text-3xl font-display text-bvblack tracking-tighter uppercase mt-1">MIE JEBEW.</h1>
                    </div>
                    <a href="#cart-section" className="relative bg-white border-2 border-bvblack hover:bg-bvyellow text-bvblack p-3 shadow-brutal hover:shadow-brutal-hover transition-all duration-200">
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" />
                        </svg>
                        <span className="absolute -top-3 -right-3 bg-bvred text-white text-xs font-display rounded-none px-2 py-0.5 border-2 border-bvblack">{totalItems}</span>
                    </a>
                </div>
            </nav>

            {/* BANNER OTOMATIS KEMBALI KE PEMBAYARAN / LACAK PESANAN */}
            {activeOrder && bannerInfo && (
                <div className="pt-24 px-6 max-w-7xl mx-auto">
                    <div className="bg-bvyellow border-4 border-bvblack shadow-brutal p-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                        <div>
                            <span className={`inline-block text-xs font-display px-2 py-0.5 border-2 border-bvblack uppercase mb-1 ${bannerInfo.badgeClass}`}>
                                {bannerInfo.badge}
                            </span>
                            <p className="font-display text-lg uppercase leading-tight">
                                Pesanan {activeOrder.OrderID} (Rp{(parseInt(activeOrder.TotalHarga, 10) || 0).toLocaleString('id-ID')})
                            </p>
                            <p className="text-xs font-bold text-gray-800">{bannerInfo.desc}</p>
                        </div>
                        <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
                            <Link
                                href={`/bayar/${activeOrder.OrderID}`}
                                className="flex-1 sm:flex-none text-center bg-bvblack text-white border-4 border-bvblack px-5 py-2.5 font-display text-sm uppercase shadow-[3px_3px_0_0_#FF2A2A] hover:bg-bvred transition-colors"
                            >
                                {bannerInfo.cta}
                            </Link>
                            <button
                                type="button"
                                onClick={dismissBanner}
                                aria-label="Tutup pengingat"
                                className="bg-white border-4 border-bvblack px-3 py-2.5 font-display text-sm hover:bg-bvcream"
                            >
                                ✕
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* HERO SECTION */}
            <header className={`${activeOrder ? 'pt-10' : 'pt-32'} pb-16 px-6 max-w-7xl mx-auto flex flex-col md:flex-row items-center gap-12 relative`}>
                <div className="md:w-1/2 space-y-8 text-center md:text-left z-10">
                    <div className="inline-block bg-bvyellow border-2 border-bvblack px-4 py-1 font-bold text-bvblack shadow-[3px_3px_0px_0px_#111] transform -rotate-2">
                        🌶️ THE SPICIEST IN TOWN
                    </div>
                    <h2 className="text-6xl md:text-7xl lg:text-8xl font-display text-bvblack leading-[0.9] uppercase">
                        PEDASNYA<br />
                        <span className="text-bvred" style={{textShadow: "4px 4px 0 #111, -1px -1px 0 #111, 1px -1px 0 #111, -1px 1px 0 #111, 1px 1px 0 #111"}}>BRUTAL.</span>
                    </h2>
                    <p className="text-bvblack font-semibold text-lg md:text-xl max-w-md mx-auto md:mx-0 border-l-4 border-bvred pl-4">
                        Pesan sekarang tanpa antre. Pilih level pedasmu, tentukan kloter, dan rasakan ledakannya di rumah.
                    </p>
                    <div className="pt-2">
                        <a href="#menu-section" className="bg-bvred border-4 border-bvblack text-white font-display text-xl py-4 px-10 shadow-brutal-lg hover:shadow-brutal hover:translate-y-1 hover:translate-x-1 transition-all duration-200 inline-block uppercase">
                            ORDER SEKARANG
                        </a>
                    </div>
                </div>
                <div className="md:w-1/2 relative w-full h-[400px] flex justify-center items-center">
                    <div className="absolute inset-0 bg-bvred border-4 border-bvblack shadow-brutal-lg transform rotate-6 w-full max-w-sm mx-auto h-[350px]"></div>
                    <div className="absolute inset-0 bg-bvyellow border-4 border-bvblack shadow-brutal transform -rotate-3 w-full max-w-sm mx-auto h-[350px]"></div>
                    <img src="https://images.unsplash.com/photo-1612929633738-8fe44f7ec841?ixlib=rb-4.0.3&auto=format&fit=crop&w=800&q=80" alt="Mie Jebew Bowl" className="relative z-10 w-full max-w-sm mx-auto object-cover h-[350px] border-4 border-bvblack shadow-brutal grayscale-[20%] contrast-125 hover:grayscale-0 transition duration-300" />
                </div>
            </header>

            <div className="marquee overflow-hidden whitespace-nowrap w-full border-y-4 border-bvblack bg-bvyellow py-3 mt-8">
                <div className="marquee-content inline-block animate-marquee">
                    <span className="font-display text-2xl text-bvblack mr-12 uppercase">🔥 100% PEDAS ASLI</span>
                    <span className="font-display text-2xl text-bvblack mr-12 uppercase">🍝 MIE JEBEW GORONTALO</span>
                    <span className="font-display text-2xl text-bvblack mr-12 uppercase">🛵 DELIVERY CEPAT</span>
                    <span className="font-display text-2xl text-bvblack mr-12 uppercase">🌶️ BERANI COBA?</span>
                    <span className="font-display text-2xl text-bvblack mr-12 uppercase">🔥 100% PEDAS ASLI</span>
                    <span className="font-display text-2xl text-bvblack mr-12 uppercase">🍝 MIE JEBEW GORONTALO</span>
                </div>
            </div>

            {/* KATALOG MENU */}
            <section id="menu-section" className="py-20 bg-bvcream">
                <div className="max-w-7xl mx-auto px-6">
                    <div className="mb-16 flex flex-col items-center">
                        <h3 className="text-5xl md:text-6xl font-display text-bvblack uppercase text-center">MENU KAMI</h3>
                        <div className="h-2 w-32 bg-bvred border-2 border-bvblack mt-6 shadow-[2px_2px_0_0_#111]"></div>
                    </div>

                    {loading ? (
                        <div className="text-center py-10 font-bold uppercase text-xl animate-pulse">MEMUAT KATALOG...</div>
                    ) : menuProduk.length === 0 ? (
                        <div className="text-center py-10 bg-white border-4 border-bvblack shadow-brutal font-bold uppercase">
                            Menu belum tersedia atau gagal dimuat. Coba refresh halaman.
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-10">
                            {menuProduk.map(produk => {
                                const stok = parseInt(produk.Stok, 10) || 0;
                                const isHabis = stok <= 0;
                                const imgUrl = produk.Gambar ? formatImg(produk.Gambar) : 'https://placehold.co/400x300?text=Mie+Jebew';

                                return (
                                    <div key={produk.ID} className="bg-white border-4 border-bvblack p-4 flex flex-col justify-between overflow-hidden shadow-brutal hover:shadow-brutal-hover hover:translate-y-1 hover:translate-x-1 transition-all duration-200 group">
                                        <div className="w-full h-56 border-4 border-bvblack overflow-hidden mb-5 relative bg-bvcream">
                                            <img src={imgUrl} className="w-full h-full object-cover grayscale-[20%] group-hover:grayscale-0 group-hover:scale-105 transition duration-500" alt={produk.Nama} />
                                            <div className={`absolute top-2 right-2 border-2 border-bvblack ${isHabis ? 'bg-bvblack text-white' : 'bg-bvyellow text-bvblack'} px-3 py-1 font-display uppercase text-sm`}>
                                                {isHabis ? 'HABIS' : `SISA ${stok}`}
                                            </div>
                                        </div>
                                        <div className="flex-1 flex flex-col">
                                            <h3 className="font-display text-2xl uppercase text-bvblack leading-tight mb-2">{produk.Nama}</h3>
                                            <p className="text-sm font-bold text-gray-600 mb-4 border-l-4 border-bvred pl-3 line-clamp-2">{produk.Deskripsi}</p>
                                            <div className="mt-auto">
                                                <p className="font-display text-3xl text-bvred mb-4" style={{textShadow: "1px 1px 0px #111"}}>Rp{(parseInt(produk.Harga, 10) || 0).toLocaleString('id-ID')}</p>
                                            </div>
                                        </div>
                                        <div className="mt-auto">
                                            {isHabis ? (
                                                <button disabled className="w-full bg-gray-300 text-gray-500 border-4 border-gray-400 py-3 font-display uppercase cursor-not-allowed">SOLD OUT</button>
                                            ) : (
                                                <button onClick={() => addToCart(produk)} className="w-full bg-bvblack text-white border-4 border-bvblack py-3 font-display uppercase hover:bg-bvred transition-colors shadow-[4px_4px_0_0_#111]">TAMBAH</button>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            </section>

            {/* CHECKOUT SECTION */}
            <section id="cart-section" className="py-20 bg-white border-t-4 border-bvblack">
                <div className="max-w-6xl mx-auto px-6">
                    <div className="mb-12"><h3 className="text-5xl md:text-6xl font-display text-bvblack uppercase">CHECKOUT.</h3></div>
                    <div className="flex flex-col lg:flex-row gap-10">
                        {/* Keranjang Kiri */}
                        <div className="lg:w-5/12 bg-bvyellow border-4 border-bvblack shadow-brutal p-6 md:p-8 flex flex-col h-fit">
                            <h4 className="text-2xl font-display uppercase mb-6 border-b-4 border-bvblack pb-4">YOUR CART</h4>
                            <div className="flex-1 space-y-4 overflow-y-auto max-h-[400px] pr-2 custom-scrollbar">
                                {cart.length === 0 ? (
                                    <p className="text-bvblack font-bold text-center py-10 uppercase">KOSONG. AYO PESAN!</p>
                                ) : (
                                    cart.map((item) => (
                                        <div key={item.ID} className="flex justify-between items-center bg-white p-4 border-4 border-bvblack shadow-[2px_2px_0_0_#111] mb-3">
                                            <div className="flex-1">
                                                <p className="text-sm font-bold text-bvblack">{item.Nama}</p>
                                                <p className="text-xs font-bold text-bvred">Rp{(parseInt(item.Harga, 10) || 0).toLocaleString('id-ID')}</p>
                                            </div>
                                            <div className="flex items-center border-2 border-bvblack bg-white">
                                                <button type="button" onClick={() => minCart(item.ID)} className="px-3 py-1 font-bold hover:bg-gray-100">-</button>
                                                <span className="px-3 py-1 font-bold text-sm border-l-2 border-r-2 border-bvblack">{item.qty}</span>
                                                <button type="button" onClick={() => addToCart(item)} className="px-3 py-1 font-bold hover:bg-gray-100">+</button>
                                            </div>
                                        </div>
                                    ))
                                )}
                            </div>
                            <div className="mt-6 pt-6 border-t-4 border-bvblack">
                                <div className="flex justify-between items-center text-2xl font-display uppercase">
                                    <span>TOTAL:</span>
                                    <span className="text-bvred" style={{textShadow: "2px 2px 0px #111, -1px -1px 0px #111, 1px -1px 0px #111, -1px 1px 0px #111, 1px 1px 0px #111"}}>Rp{(totalRupiah || 0).toLocaleString('id-ID')}</span>
                                </div>
                            </div>
                        </div>

                        {/* Form Kanan */}
                        <div className="lg:w-7/12 bg-white border-4 border-bvblack shadow-brutal p-6 md:p-8">
                            <form onSubmit={handleCheckout} className="space-y-6">
                                <div>
                                    <label className="block text-xl font-display uppercase mb-2">SIAPA NAMA KAMU?</label>
                                    <input
                                        type="text"
                                        required
                                        placeholder="NAMA LENGKAP"
                                        value={nama}
                                        onChange={(e) => setNama(e.target.value)}
                                        className="w-full bg-bvcream border-4 border-bvblack p-4 font-bold focus:bg-white focus:outline-none shadow-[4px_4px_0_0_#111]"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xl font-display uppercase mb-2">NOMOR WHATSAPP</label>
                                    <input
                                        type="tel"
                                        required
                                        placeholder="CONTOH: 0853436..."
                                        value={noHp}
                                        onChange={(e) => setNoHp(e.target.value)}
                                        className="w-full bg-bvcream border-4 border-bvblack p-4 font-bold focus:bg-white focus:outline-none shadow-[4px_4px_0_0_#111]"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xl font-display uppercase mb-2">KIRIM KE MANA?</label>
                                    <button
                                        type="button"
                                        onClick={handleBukaPeta}
                                        className="w-full bg-bvblack text-white border-4 border-bvblack py-3 font-display uppercase hover:bg-bvred flex justify-center items-center gap-2 mb-4 shadow-[4px_4px_0_0_#111]"
                                    >
                                        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"></path><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"></path></svg>
                                        {isMapOpen ? 'PETA LOKASI AKTIF' : 'BUKA PETA LOKASI'}
                                    </button>

                                    {isMapOpen && (
                                        <div className="flex-col gap-3 mb-4 bg-bvyellow p-4 border-4 border-bvblack shadow-[4px_4px_0_0_#111] flex">
                                            <div className="flex flex-col sm:flex-row gap-3 z-10">
                                                <div className="flex-1 flex gap-2">
                                                    <input
                                                        type="text"
                                                        value={searchQuery}
                                                        onChange={(e) => setSearchQuery(e.target.value)}
                                                        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleCariLokasi(); } }}
                                                        placeholder="CARI NAMA JALAN..."
                                                        className="w-full border-4 border-bvblack p-2 font-bold focus:outline-none bg-white"
                                                    />
                                                    <button type="button" onClick={handleCariLokasi} className="bg-bvblack text-white px-6 font-display uppercase border-4 border-bvblack hover:bg-bvred transition-colors">
                                                        Cari
                                                    </button>
                                                </div>
                                                <button type="button" onClick={handleGpsSaya} className="bg-bvred text-white border-4 border-bvblack px-4 py-2 font-display uppercase hover:bg-bvblack transition-colors shrink-0">
                                                    GPS SAYA
                                                </button>
                                            </div>
                                            {mapStatus && (
                                                <p className="text-xs font-bold uppercase bg-white border-2 border-bvblack px-3 py-1.5 animate-pulse">
                                                    📡 {mapStatus}
                                                </p>
                                            )}
                                            <div id="mapContainer" ref={mapRef} className="w-full h-64 border-4 border-bvblack z-0 bg-gray-200"></div>
                                        </div>
                                    )}

                                    <textarea
                                        rows="3"
                                        placeholder="PATOKAN DETAIL RUMAH (Cth: Pagar hitam, depan masjid)"
                                        required
                                        value={alamat}
                                        onChange={(e) => setAlamat(e.target.value)}
                                        className="w-full bg-bvcream border-4 border-bvblack p-4 font-bold focus:bg-white focus:outline-none shadow-[4px_4px_0_0_#111]"
                                    ></textarea>
                                </div>
                                <div>
                                    <label className="block text-xl font-display uppercase mb-2">PILIH KLOTER (HARI INI)</label>

                                    {jamSekarang === null ? (
                                        <div className="bg-bvcream text-gray-500 font-bold p-4 border-4 border-bvblack uppercase">
                                            Memuat jadwal kloter...
                                        </div>
                                    ) : jamSekarang >= 19 ? (
                                        <div className="bg-bvred text-white font-bold p-4 border-4 border-bvblack uppercase shadow-[4px_4px_0_0_#111]">
                                            Maaf, Semua Kloter Hari Ini Sudah Tutup!
                                        </div>
                                    ) : (
                                        <select
                                            value={kloter}
                                            onChange={(e) => setKloter(e.target.value)}
                                            className="w-full bg-bvcream border-4 border-bvblack p-4 font-bold focus:bg-white outline-none shadow-[4px_4px_0_0_#111]"
                                        >
                                            {jamSekarang < 12 && <option value="Siang">☀️ KLOTER SIANG (12:00 - 13:00)</option>}
                                            {jamSekarang < 15 && <option value="Sore">⛅ KLOTER SORE (15:00 - 16:00)</option>}
                                            {jamSekarang < 19 && <option value="Malam">🌙 KLOTER MALAM (19:00 - 20:00)</option>}
                                        </select>
                                    )}
                                </div>
                                <button
                                    type="submit"
                                    disabled={isProcessing || cart.length === 0 || jamSekarang === null || jamSekarang >= 19}
                                    className="w-full bg-bvred border-4 border-bvblack text-white font-display text-2xl uppercase py-5 mt-6 shadow-brutal-lg hover:translate-y-1 hover:translate-x-1 transition-all disabled:opacity-50"
                                >
                                    {isProcessing ? 'MEMPROSES...' : 'LANJUT KE PEMBAYARAN QRIS'}
                                </button>
                                {statusPesan && <div className="mt-4 text-center font-bold text-lg p-4 border-4 border-bvblack bg-bvyellow uppercase">{statusPesan}</div>}
                            </form>
                        </div>
                    </div>
                </div>
            </section>
        </>
    );
}