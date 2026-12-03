const Net = {
  s: null,
  connect() {
    if (!window.io) return null;
    if (!this.s) this.s = io();
    return this.s;
  },
  emit(...a) { if (this.s) this.s.emit(...a); }
};
