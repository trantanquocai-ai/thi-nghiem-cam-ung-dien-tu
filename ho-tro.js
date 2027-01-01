/* Tệp hỗ trợ để trang chạy mượt và mở nhanh. Thiếu tệp này trang vẫn chạy bình thường. */
(() => {
  // 1. Bóng đổ chỉ tính lại khi có vật dịch chuyển. Khi đứng yên hoặc chỉ xoay góc nhìn, card đồ hoạ đỡ phải vẽ cả bàn thêm hai lần.
  let cu = NaN, dem = 0;
  const dau = o => { // một con số đại diện cho vị trí và hình dạng của mọi vật đang đổ bóng
    let h = 7;
    const di = q => {
      if (!q.visible) return;
      if (q.isLight) h = (h * 31 + (q.castShadow ? 1 : 2)) % 1e9;
      else if (q.castShadow && q.geometry) {
        const m = q.matrixWorld.elements; let t = q.geometry.id;
        for (let k = 0; k < 16; k++) t = t * 1.37 + m[k] * (k + 3.1);
        if (q.isInstancedMesh) t += q.count * 7.7 + q.instanceMatrix.version * 3.3;
        h = (h * 31 + t * 977) % 1e9;
      }
      for (const c of q.children) di(c);
    };
    di(o); return h;
  };
  window.HoTro = {
    ve(V) {
      const s = V.s, b = V.r.shadowMap; s.updateMatrixWorld(); const h = dau(s), moi = h !== cu || ++dem > 120;
      if (moi) { cu = h; dem = 0; }
      b.autoUpdate = false; b.needsUpdate = moi; s.matrixWorldAutoUpdate = false;
      try { V.r.render(s, V.cam); } finally { s.matrixWorldAutoUpdate = true; b.autoUpdate = true; }
      return moi;
    }
  };
  // 2. Lưu trang vào máy: lần sau mở nhanh, mất mạng vẫn dùng được, có bản mới thì lấy ngay
  if ('serviceWorker' in navigator && isSecureContext && location.protocol !== 'file:') addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => { }));
})();
