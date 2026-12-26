/**
 * Strike Zone — External Asset Loader (GitHub Pages / Mobile Optimized)
 * Loads real .glb 3D models & PBR texture maps (Albedo, Normal, Roughness)
 * from ./assets/manifest.json with automatic silent fallback to procedural assets.
 *
 * Usage in index.html (after Three.js r128):
 *   <script src="https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/GLTFLoader.js"></script>
 *   <script src="./asset_loader.js"></script>
 */
(function () {
  const DEFAULT_MANIFEST = './assets/manifest.json';

  const state = {
    ready: false,
    manifest: null,
    models: {},      // key -> { scene, animations, cfg }
    textures: {},    // key -> { map, normalMap, roughnessMap }
    loadedCount: 0,
    failedCount: 0
  };

  function joinUrl(base, rel) {
    if (!rel) return '';
    if (/^https?:\/\//i.test(rel) || rel.startsWith('./') || rel.startsWith('/')) return rel;
    return `${base.replace(/\/+$/, '')}/${rel.replace(/^\/+/, '')}`;
  }

  function loadTex(loader, url, isColor, repeat, maxAniso) {
    return new Promise(resolve => {
      if (!url) return resolve(null);
      loader.load(
        url,
        tex => {
          tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
          if (repeat && repeat.length === 2) tex.repeat.set(repeat[0], repeat[1]);
          tex.encoding = isColor ? THREE.sRGBEncoding : THREE.LinearEncoding;
          tex.anisotropy = Math.min(maxAniso || 4, 8);
          tex.needsUpdate = true;
          state.loadedCount++;
          resolve(tex);
        },
        undefined,
        () => {
          state.failedCount++;
          resolve(null);
        }
      );
    });
  }

  function loadGLB(loader, url, cfg) {
    return new Promise(resolve => {
      if (!url) return resolve(null);
      loader.load(
        url,
        gltf => {
          const root = gltf.scene || (gltf.scenes && gltf.scenes[0]);
          if (!root) return resolve(null);
          root.traverse(obj => {
            if (obj.isMesh) {
              obj.castShadow = cfg.castShadows !== false;
              obj.receiveShadow = cfg.receiveShadows !== false;
              if (obj.material) {
                obj.material.envMapIntensity = 1.05;
                obj.material.needsUpdate = true;
              }
            }
          });
          state.loadedCount++;
          resolve({ scene: root, animations: gltf.animations || [], cfg });
        },
        undefined,
        () => {
          state.failedCount++;
          resolve(null);
        }
      );
    });
  }

  async function init(renderer, manifestUrl = DEFAULT_MANIFEST) {
    if (typeof THREE === 'undefined') return state;
    try {
      const res = await fetch(manifestUrl, { cache: 'no-cache' });
      if (!res.ok) return state;
      const manifest = await res.json();
      if (!manifest || manifest.enabled === false) return state;
      state.manifest = manifest;

      const base = manifest.basePath || './assets';
      const maxAniso = renderer && renderer.capabilities
        ? Math.min(renderer.capabilities.getMaxAnisotropy(), (manifest.mobile && manifest.mobile.maxAnisotropy) || 4)
        : 4;

      const texLoader = new THREE.TextureLoader();
      const jobs = [];

      // 1) Load PBR Texture Sets (Albedo + Normal + Roughness)
      if (manifest.textures) {
        Object.entries(manifest.textures).forEach(([key, cfg]) => {
          const job = (async () => {
            const [map, normalMap, roughnessMap] = await Promise.all([
              loadTex(texLoader, joinUrl(base, cfg.map), true, cfg.repeat, maxAniso),
              loadTex(texLoader, joinUrl(base, cfg.normalMap), false, cfg.repeat, maxAniso),
              loadTex(texLoader, joinUrl(base, cfg.roughnessMap), false, cfg.repeat, maxAniso)
            ]);
            if (map || normalMap || roughnessMap) {
              state.textures[key] = { map, normalMap, roughnessMap };
            }
          })();
          jobs.push(job);
        });
      }

      // 2) Load GLB 3D Models (if GLTFLoader script is present)
      if (manifest.models && typeof THREE.GLTFLoader === 'function') {
        const gltfLoader = new THREE.GLTFLoader();
        Object.entries(manifest.models).forEach(([key, cfg]) => {
          const job = (async () => {
            const loaded = await loadGLB(gltfLoader, joinUrl(base, cfg.url), {
              ...cfg,
              castShadows: manifest.mobile ? manifest.mobile.castShadows : true,
              receiveShadows: manifest.mobile ? manifest.mobile.receiveShadows : true
            });
            if (loaded) state.models[key] = loaded;
          })();
          jobs.push(job);
        });
      }

      await Promise.all(jobs);
      state.ready = true;
      console.info(`[StrikeAssets] Ready — loaded: ${state.loadedCount}, missing/fallback: ${state.failedCount}`);
    } catch (err) {
      // Offline single-file or missing manifest: silently keep procedural visuals
      console.info('[StrikeAssets] Using built-in procedural fallback.');
    }
    return state;
  }

  /**
   * Upgrades an existing MeshStandardMaterial in-place if real PBR maps were loaded.
   */
  function applyTextureSet(material, key, normalStrength = 0.85) {
    const set = state.textures[key];
    if (!material || !set) return false;
    if (set.map) material.map = set.map;
    if (set.normalMap) {
      material.normalMap = set.normalMap;
      material.normalScale = new THREE.Vector2(normalStrength, normalStrength);
      material.bumpMap = null;
    }
    if (set.roughnessMap) material.roughnessMap = set.roughnessMap;
    material.needsUpdate = true;
    return true;
  }

  /**
   * Returns a configured clone of a loaded .glb model, or null if not available.
   */
  function getModelClone(key) {
    const entry = state.models[key];
    if (!entry) return null;
    const clone = entry.scene.clone(true);
    const cfg = entry.cfg || {};
    if (typeof cfg.scale === 'number') clone.scale.setScalar(cfg.scale);
    if (typeof cfg.rotY === 'number') clone.rotation.y = cfg.rotY;
    if (Array.isArray(cfg.pos) && cfg.pos.length === 3) {
      clone.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2]);
    }
    return clone;
  }

  function hasModel(key) {
    return Boolean(state.models[key]);
  }

  window.StrikeAssets = {
    init,
    applyTextureSet,
    getModelClone,
    hasModel,
    get status() {
      return {
        ready: state.ready,
        loaded: state.loadedCount,
        fallback: state.failedCount,
        models: Object.keys(state.models),
        textures: Object.keys(state.textures)
      };
    }
  };
})();
