(function() {
  try {
    // ==========================================================================
    // INICIALIZACIÓN CLIENTE SUPABASE (Compatible con UMD y Navegador)
    // ==========================================================================
    const createClientFn = (window.supabase && typeof window.supabase.createClient === "function")
      ? window.supabase.createClient
      : (window.supabaseLib?.createClient || null);

    const SUPABASE_URL = "https://groovgqinottevexbube.supabase.co";
    const SUPABASE_KEY = "sb_publishable_9X35eEpRRet9gA46CrHMGA_2JWoT5PR";

    const supabaseClient = createClientFn ? createClientFn(SUPABASE_URL, SUPABASE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true
      }
    }) : null;

    window.supabase = supabaseClient;
    window.supabaseClient = supabaseClient;

    const USER_DOMAIN = "sistema.local";
    const gate = document.getElementById("authGate");
    const msg = document.getElementById("authMsg");

    function setMsg(t = "") { 
      if (msg) msg.textContent = t; 
    }

    function setUserTag(tag) {
      const t = String(tag || "").trim();
      if (!t) return;
      window.currentUserTag = t;
      localStorage.setItem("userTag", t);
    }

    // ==========================================================================
    // FILTRO GLOBAL COMPARTIDO
    // ==========================================================================
    window.fechaSeleccionada = "";

    // ==========================================================================
    // VALIDAR SESIÓN
    // ==========================================================================
    async function getSessionOrFail() {
      let u = (typeof usuarioLogueado !== "undefined" && usuarioLogueado) ? usuarioLogueado : null;
      if (!u) {
        try {
          const s = localStorage.getItem("sesionLimpiezas_v1") || sessionStorage.getItem("sesionLimpiezas_v1");
          if (s) u = JSON.parse(s);
        } catch(e) {}
      }

      if (!u) {
        if (typeof showToast === "function") {
          showToast("error", "Sesión requerida", "Por favor inicia sesión para continuar");
        }
        const modal = document.getElementById("modalLogin");
        if (modal) modal.style.display = "flex";
        throw new Error("No session");
      }

      return {
        user: {
          id: u.id || u.usuario,
          email: u.usuario,
          user_metadata: { name: u.nombre }
        }
      };
    }
    window.getSessionOrFail = getSessionOrFail;

    // ==========================================================================
    // GUARDAR REGISTROS (NC en 'limpiezas', ND200 y ND300 en 'reversiones')
    // ==========================================================================
    window.guardarLimpiezaBatch = async function(registros) {
      if (!Array.isArray(registros) || registros.length === 0) return;

      const client = window.supabase || supabaseClient;
      if (!client) {
        console.error("Cliente Supabase no disponible para guardar.");
        return;
      }

      try {
        const session = await getSessionOrFail();
        let u = (typeof usuarioLogueado !== "undefined" && usuarioLogueado) ? usuarioLogueado : null;
        const rawUserId = (u && u.id) ? u.id : (session?.user?.id || null);
        const esUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(rawUserId || ""));
        const userId = esUuid ? rawUserId : null;

        // Separar según la regla:
        // - NC200 (Limpiezas NC) -> se guardan en la tabla 'limpiezas'
        // - ND200 y ND300 (Reversiones) -> se guardan en la tabla 'reversiones'
        const registrosNC = [];
        const registrosND = [];

        registros.forEach(r => {
          const tipoOrig = String(r.tipo_limpieza || "").toUpperCase().trim();
          let tipoFinal = tipoOrig;
          if (tipoOrig === "NC" || tipoOrig === "NC200") tipoFinal = "NC200";
          else if (tipoOrig === "ND200") tipoFinal = "ND200";
          else if (tipoOrig === "ND300") tipoFinal = "ND300";

          const itemLimpio = {
            factura: String(r.factura).trim(),
            billingid: String(r.billingid).trim(),
            monto: Number(r.monto) || 0,
            raiz: String(r.raiz).trim(),
            cedula: String(r.cedula || "").trim(),
            tipo_limpieza: tipoFinal,
            user_id: userId,
            created_at: new Date().toISOString()
          };

          if (tipoFinal === "NC200") {
            registrosNC.push(itemLimpio);
          } else if (tipoFinal === "ND200" || tipoFinal === "ND300") {
            registrosND.push(itemLimpio);
          }
        });

        // 1. Guardar en 'limpiezas' (Solo NC 200)
        if (registrosNC.length > 0) {
          const raicesNC = [...new Set(registrosNC.map(r => r.raiz).filter(Boolean))];
          if (raicesNC.length > 0) {
            try {
              await client.from("limpiezas").delete().in("raiz", raicesNC);
            } catch (eDel) {
              console.warn("Aviso al depurar raíz previa en limpiezas:", eDel);
            }
          }

          let { error: errNC } = await client
            .from("limpiezas")
            .upsert(registrosNC, { onConflict: "factura" });

          // Si falla por clave foránea (user_id no está en auth.users), reintentar con user_id: null
          if (errNC && (errNC.code === "23503" || String(errNC.message || "").includes("foreign key"))) {
            const registrosSinUid = registrosNC.map(r => ({ ...r, user_id: null }));
            const retryNC = await client.from("limpiezas").upsert(registrosSinUid, { onConflict: "factura" });
            errNC = retryNC.error;
          }

          if (errNC) {
            console.error("Error al guardar NC en 'limpiezas':", errNC);
            if (typeof showToast === "function") {
              showToast("error", "Error al guardar NC en historial", errNC.code === "42501" ? "Falta permiso RLS en tabla 'limpiezas'. Ejecuta el script SQL en Supabase." : (errNC.message || "Error en Supabase"));
            }
          } else {
            console.log(`✅ ${registrosNC.length} registros NC200 guardados en 'limpiezas'.`);
          }
        }

        // 2. Guardar en 'reversiones' (Solo ND 200 y ND 300)
        if (registrosND.length > 0) {
          const raicesND = [...new Set(registrosND.map(r => r.raiz).filter(Boolean))];
          if (raicesND.length > 0) {
            try {
              await client.from("reversiones").delete().in("raiz", raicesND);
            } catch (eDel) {
              console.warn("Aviso al depurar raíz previa en reversiones:", eDel);
            }
          }

          let { error: errND } = await client
            .from("reversiones")
            .upsert(registrosND, { onConflict: "factura" });

          // Si falla por clave foránea (reversiones_user_id_fkey), reintentar con user_id: null
          if (errND && (errND.code === "23503" || String(errND.message || "").includes("foreign key"))) {
            const registrosSinUid = registrosND.map(r => ({ ...r, user_id: null }));
            const retryND = await client.from("reversiones").upsert(registrosSinUid, { onConflict: "factura" });
            errND = retryND.error;
          }

          if (errND) {
            console.error("Error al guardar ND en 'reversiones':", errND);
            if (errND.code === "PGRST205") {
              const avisoMsg = "⚠️ Supabase aún no tiene la tabla 'reversiones' en la caché de su API (PGRST205). Ejecuta en el SQL Editor: GRANT ALL ON TABLE public.reversiones TO anon, authenticated; NOTIFY pgrst, 'reload schema';";
              console.warn(avisoMsg);
              if (typeof showToast === "function") {
                showToast("warn", "Falta permiso API en 'reversiones'", "Ejecuta los permisos en el SQL Editor de Supabase.");
              }
            } else {
              if (typeof showToast === "function") {
                showToast("error", "Error al guardar reversión", errND.message || "Error en Supabase.");
              }
            }
          } else {
            console.log(`✅ ${registrosND.length} reversiones (${registrosND.map(r => r.tipo_limpieza).join(', ')}) guardadas en 'reversiones'.`);
          }
        }

      } catch (err) {
        console.error("Excepción en guardarLimpiezaBatch:", err);
      }
    };

    // ==========================================================================
    // BUSCAR POR CÉDULAS O RAÍCES (EN 'limpiezas' Y EN 'reversiones')
    // ==========================================================================
    window.buscarPorCedulasND = async function(valores) {
      if (!supabaseClient) return [];
      const consultas = valores.map(v => `cedula.eq.${v},raiz.eq.${v}`);
      const facturasVistas = new Set();
      const resultados = [];

      // Buscar ÚNICAMENTE en tabla 'limpiezas' (NC 200).
      // 'reversiones' (ND 200 / ND 300) es solo para llevar el registro y no se consulta aquí.
      try {
        const { data: dataNC, error: errNC } = await supabaseClient
          .from("limpiezas")
          .select("raiz,billingid,monto,factura,cedula,tipo_limpieza")
          .ilike("tipo_limpieza", "%NC%")
          .or(consultas.join(","));

        if (!errNC && Array.isArray(dataNC)) {
          dataNC.forEach(r => {
            if (!facturasVistas.has(r.factura)) {
              facturasVistas.add(r.factura);
              resultados.push(r);
            }
          });
        }
      } catch (eNC) {
        console.warn("Aviso buscando en limpiezas (NC 200):", eNC);
      }

      return resultados;
    };

    // ==========================================================================
    // AUTH & GATE (Compatibilidad con usuarios_limpiezas y auth.js)
    // ==========================================================================
    async function isAuthorized() {
      return !!(window.usuarioLogueado || localStorage.getItem("sesionLimpiezas_v1") || sessionStorage.getItem("sesionLimpiezas_v1"));
    }

    async function refreshGate() {
      const modal = document.getElementById("modalLogin");
      const u = window.usuarioLogueado || (() => {
        try {
          const s = localStorage.getItem("sesionLimpiezas_v1") || sessionStorage.getItem("sesionLimpiezas_v1");
          return s ? JSON.parse(s) : null;
        } catch(e) { return null; }
      })();

      if (u) {
        if (modal) modal.style.display = "none";
        if (typeof actualizarUIUsuario === "function") actualizarUIUsuario();
      } else {
        if (modal) modal.style.display = "flex";
      }
    }
    window.refreshGate = refreshGate;

    window.authLogin = () => { if (typeof ejecutarLogin === "function") ejecutarLogin(); };
    window.authRegister = () => { if (typeof cambiarTabLogin === "function") cambiarTabLogin('registro'); };
    window.authLogout = () => { if (typeof cerrarSesionUsuario === "function") cerrarSesionUsuario(); };

    // ==========================================================================
    // HISTORIAL CON PAGINACIÓN Y FILTRO (UNIFICADO 'limpiezas' Y 'reversiones')
    // ==========================================================================
    let page = 0;
    const limit = 200;
    let loading = false;
    let noMoreData = false;
    let cacheUsuarios = null;

    window.cargarHistorial = async (reset = true) => {
      try {
        if (loading) return;
        if (!reset && noMoreData) return;

        await getSessionOrFail();

        const tbody = document.getElementById("tablaHistorial");
        if (!tbody) return;

        if (reset) {
          tbody.innerHTML = "";
          page = 0;
          noMoreData = false;
          window._raizLoteReciente = new Map();
          const chkAll = document.getElementById("chkSelectAllHist");
          if (chkAll) chkAll.checked = false;
        }

        if (!window._raizLoteReciente) {
          window._raizLoteReciente = new Map();
        }

        loading = true;

        const from = page * limit;
        const to = from + limit - 1;

        // 1. LEER VALORES DIRECTAMENTE DEL DOM
        const inputFecha = document.getElementById("fechaFiltro");
        const selectTipo = document.getElementById("tipoFiltro");
        const inputCedula = document.getElementById("cedulaFiltro");

        const fechaVal = inputFecha ? inputFecha.value.trim() : "";
        const tipoVal = (selectTipo && selectTipo.value) ? selectTipo.value.trim().toUpperCase() : "NC200";
        const cedulaVal = inputCedula ? inputCedula.value.trim() : "";

        // Historiales separados por tipo:
        // - NC200 solo consulta 'limpiezas'
        // - ND200 y ND300 consultan 'reversiones' y también registros históricos en 'limpiezas'
        const consultarLimpiezas = true;
        const consultarReversiones = tipoVal === "ND200" || tipoVal === "ND300";

        function aplicarFiltros(query, tabla) {
          if (fechaVal) {
            if (fechaVal.includes(" to ")) {
              const partes = fechaVal.split(" to ");
              const desde = partes[0].trim();
              const hasta = (partes[1] || partes[0]).trim();
              query = query
                .gte("created_at", `${desde}T00:00:00`)
                .lte("created_at", `${hasta}T23:59:59`);
            } else {
              query = query
                .gte("created_at", `${fechaVal}T00:00:00`)
                .lte("created_at", `${fechaVal}T23:59:59`);
            }
          }

          if (tipoVal === "NC200") {
            query = query.ilike("tipo_limpieza", "%NC%");
          } else if (tipoVal === "ND200") {
            query = query.ilike("tipo_limpieza", "%ND200%");
          } else if (tipoVal === "ND300") {
            query = query.ilike("tipo_limpieza", "%ND300%");
          }

          if (cedulaVal) {
            const tokens = cedulaVal.split(/[,;\s]+/).map(t => t.trim().replace(/[%_(),]/g, "")).filter(Boolean);
            if (tokens.length === 1) {
              query = query.ilike("cedula", `%${tokens[0]}%`);
            } else if (tokens.length > 1) {
              const orExpr = tokens.map(t => `cedula.ilike.%${t}%`).join(",");
              query = query.or(orExpr);
            }
          }

          return query;
        }

        let datos = [];

        // Consultar 'limpiezas' (NC 200)
        if (consultarLimpiezas) {
          try {
            let qNC = supabaseClient
              .from("limpiezas")
              .select("*")
              .order("created_at", { ascending: false })
              .range(from, to);

            qNC = aplicarFiltros(qNC, "limpiezas");
            const { data: dataNC, error: errNC } = await qNC;
            if (!errNC && Array.isArray(dataNC)) {
              dataNC.forEach(it => {
                it._tablaOrigen = "limpiezas";
                datos.push(it);
              });
            }
          } catch (eNC) {
            console.warn("Aviso al consultar limpiezas:", eNC);
          }
        }

        // Consultar 'reversiones' (ND 200 y ND 300)
        if (consultarReversiones) {
          try {
            let qND = supabaseClient
              .from("reversiones")
              .select("*")
              .order("created_at", { ascending: false })
              .range(from, to);

            qND = aplicarFiltros(qND, "reversiones");
            const { data: dataND, error: errND } = await qND;
            if (!errND && Array.isArray(dataND)) {
              dataND.forEach(it => {
                it._tablaOrigen = "reversiones";
                datos.push(it);
              });
            }
          } catch (eND) {
            console.warn("Aviso al consultar reversiones:", eND);
          }
        }

        // Cachear nombres de usuarios desde usuarios_limpiezas y autorizados
        if (!cacheUsuarios) {
          cacheUsuarios = {};
          try {
            const { data: usuarios } = await supabaseClient.from("usuarios_limpiezas").select("id, nombre, usuario");
            (usuarios || []).forEach(u => {
              if (u.id) cacheUsuarios[u.id] = u.nombre || u.usuario;
              if (u.usuario) cacheUsuarios[u.usuario] = u.nombre || u.usuario;
            });
          } catch(e) {}
          try {
            const { data: auts } = await supabaseClient.from("autorizados").select("user_id, Nombre");
            (auts || []).forEach(u => {
              if (u.user_id && !cacheUsuarios[u.user_id]) cacheUsuarios[u.user_id] = u.Nombre;
            });
          } catch(e) {}
        }

        if (datos.length === 0) {
          if (page === 0) {
            const labelTipo = tipoVal === "NC200" ? "NC 200" : tipoVal === "ND200" ? "ND 200" : tipoVal === "ND300" ? "ND 300" : tipoVal;
            tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding:24px; color:var(--muted);">No hay registros de <strong>${labelTipo}</strong> con los filtros actuales.</td></tr>`;
          }
          noMoreData = true;
          loading = false;
          return;
        }

        // Ordenar registros por fecha descendente
        datos.sort((a, b) => {
          const tA = a.created_at ? new Date(a.created_at).getTime() : 0;
          const tB = b.created_at ? new Date(b.created_at).getTime() : 0;
          return tB - tA;
        });

        const facturasVistas = new Set();
        const fragment = document.createDocumentFragment();

        function renderizarBadgeTipo(tipo) {
          const t = String(tipo || "").toUpperCase().trim();
          if (t === "NC200" || t === "NC") {
            return `<span class="pill pill-nc" style="font-size:11px; background:rgba(0, 216, 245, 0.15); color:#00d8f5; border:1px solid rgba(0, 216, 245, 0.35); font-weight:700;">🧾 NC 200</span>`;
          }
          if (t === "ND200") {
            return `<span class="pill pill-nd200" style="font-size:11px; background:rgba(245, 158, 11, 0.15); color:#f59e0b; border:1px solid rgba(245, 158, 11, 0.35); font-weight:700;">📄 ND 200</span>`;
          }
          if (t === "ND300") {
            return `<span class="pill pill-nd300" style="font-size:11px; background:rgba(192, 132, 252, 0.15); color:#c084fc; border:1px solid rgba(192, 132, 252, 0.35); font-weight:700;">📄 ND 300</span>`;
          }
          return `<span class="pill" style="font-size:11px;">${tipo || "-"}</span>`;
        }

        datos.forEach(item => {
          const factura = String(item.factura || "").trim();
          if (facturasVistas.has(factura)) return;
          facturasVistas.add(factura);

          // Si no hay filtro de fecha específico, mostrar únicamente la versión más reciente por raíz
          if (!fechaVal) {
            const rz = String(item.raiz || "").trim();
            const itemTime = item.created_at ? new Date(item.created_at).getTime() : 0;
            if (rz && itemTime > 0) {
              if (!window._raizLoteReciente.has(rz)) {
                window._raizLoteReciente.set(rz, itemTime);
              } else {
                const tiempoNuevo = window._raizLoteReciente.get(rz);
                if (Math.abs(tiempoNuevo - itemTime) > 10 * 60 * 1000) {
                  return;
                }
              }
            }
          }

          const badgeTipo = renderizarBadgeTipo(item.tipo_limpieza);
          const origen = item._tablaOrigen || "limpiezas";

          const tr = document.createElement("tr");
          tr.innerHTML = `
            <td style="text-align:center;">
              <input type="checkbox" class="chkHist" data-json="${encodeURIComponent(JSON.stringify(item))}">
            </td>
            <td>${item.factura ?? ""}</td>
            <td>${item.billingid ?? ""}</td>
            <td>${item.monto ?? ""}</td>
            <td>${item.raiz ?? ""}</td>
            <td>${badgeTipo}</td>
            <td>${item.created_at ? new Date(item.created_at).toLocaleString() : "-"}</td>
            <td>${item.cedula ?? ""}</td>
            <td>${cacheUsuarios[item.user_id] ?? "Usuario desconocido"}</td>
            <td style="text-align:center;">
              <button type="button" class="btn-del-row" title="Borrar registro" onclick="confirmarBorrarUna('${item.id || ''}', '${item.factura || ''}', '${origen}')">🗑️</button>
            </td>
          `;
          fragment.appendChild(tr);
        });

        tbody.appendChild(fragment);
        page++;
        loading = false;
      } catch (e) {
        loading = false;
        console.warn("Historial cancelado por sesión:", e);
      }
    };

    // ==========================================================================
    // BORRAR REGISTROS (EN 'limpiezas' O 'reversiones' SEGÚN CORRESPONDA)
    // ==========================================================================
    window.ejecutarBorradoLimpiezas = async function(items) {
      if (!Array.isArray(items) || items.length === 0) return;

      const client = window.supabase || supabaseClient;
      if (!client) {
        alert("❌ Error: No se pudo conectar con la base de datos de Supabase. Revisa tu conexión a internet.");
        return;
      }

      try {
        if (typeof getSessionOrFail === "function") {
          await getSessionOrFail();
        }

        const itemsLimpiezas = items.filter(it => it._tablaOrigen === "limpiezas" || !it._tablaOrigen);
        const itemsReversiones = items.filter(it => it._tablaOrigen === "reversiones");

        let eliminados = 0;
        let resError = null;

        // 1. Borrar en tabla 'limpiezas'
        if (itemsLimpiezas.length > 0) {
          const ids = itemsLimpiezas.map(it => it.id).filter(Boolean);
          const facturas = itemsLimpiezas.map(it => it.factura).filter(Boolean);

          if (ids.length > 0) {
            try {
              const { data, error } = await client
                .from("limpiezas")
                .delete()
                .in("id", ids)
                .select("id, factura");

              if (error) resError = error;
              else if (Array.isArray(data)) eliminados += data.length;
            } catch (e) {
              resError = e;
            }
          }

          if (eliminados === 0 && facturas.length > 0) {
            try {
              const { data, error } = await client
                .from("limpiezas")
                .delete()
                .in("factura", facturas)
                .select("id, factura");

              if (error && !resError) resError = error;
              else if (Array.isArray(data)) eliminados += data.length;
            } catch (e) {
              if (!resError) resError = e;
            }
          }
        }

        // 2. Borrar en tabla 'reversiones'
        if (itemsReversiones.length > 0) {
          const idsRev = itemsReversiones.map(it => it.id).filter(Boolean);
          const facturasRev = itemsReversiones.map(it => it.factura).filter(Boolean);

          if (idsRev.length > 0) {
            try {
              const { data, error } = await client
                .from("reversiones")
                .delete()
                .in("id", idsRev)
                .select("id, factura");

              if (error) resError = error;
              else if (Array.isArray(data)) eliminados += data.length;
            } catch (e) {
              resError = e;
            }
          }

          if (facturasRev.length > 0) {
            try {
              const { data, error } = await client
                .from("reversiones")
                .delete()
                .in("factura", facturasRev)
                .select("id, factura");

              if (error && !resError) resError = error;
              else if (Array.isArray(data)) eliminados += data.length;
            } catch (e) {
              if (!resError) resError = e;
            }
          }
        }

        // Evaluar resultado
        if (resError && eliminados === 0) {
          console.error("Error al borrar en Supabase:", resError);
          alert("❌ Error de Supabase al borrar: " + (resError.message || JSON.stringify(resError)));
          if (typeof showToast === "function") {
            showToast("error", "Error al borrar", resError.message || "Error en la base de datos.");
          }
          return;
        }

        if (eliminados === 0) {
          console.warn("Supabase devolvió 0 filas eliminadas. Bloqueado por RLS o no encontrado.");
          const explicacion = 
            "⚠️ No se pudo eliminar el registro de la base de datos (0 filas eliminadas).\n\n" +
            "Motivo: Verifica que tus políticas RLS en Supabase permitan DELETE a los usuarios autenticados.";
          alert(explicacion);
          if (typeof showToast === "function") {
            showToast("warn", "No eliminado", "Bloqueado por permisos RLS de Supabase.");
          }
          return;
        }

        const msj = eliminados === 1 ? "1 registro eliminado con éxito." : `${eliminados} registros eliminados con éxito.`;
        if (typeof showToast === "function") {
          showToast("success", "Eliminado", msj);
        }

        // Recargar tabla de historial
        if (typeof window.cargarHistorial === "function") {
          await window.cargarHistorial(true);
        }

        // Actualizar ranking si está disponible
        if (typeof cargarEstadisticas === "function") {
          cargarEstadisticas(true);
        }
      } catch (err) {
        console.error("Excepción al ejecutar borrado:", err);
        alert("❌ Ocurrió un error al intentar eliminar: " + (err.message || err));
      }
    };

    // ==========================================================================
    // DEPURAR RAÍCES DUPLICADAS EN LA BASE DE DATOS ('limpiezas' Y 'reversiones')
    // ==========================================================================
    window.depurarRaicesDuplicadas = async function() {
      const client = window.supabase || supabaseClient;
      if (!client) {
        alert("Error: Supabase no está conectado.");
        return;
      }

      try {
        if (typeof getSessionOrFail === "function") {
          await getSessionOrFail();
        }

        if (typeof showToast === "function") {
          showToast("warn", "Analizando...", "Escaneando raíces en limpiezas y reversiones...");
        }

        const tablas = ["limpiezas", "reversiones"];
        let totalEliminados = 0;

        for (const tabla of tablas) {
          const { data: todas, error } = await client
            .from(tabla)
            .select("id, raiz, created_at, factura")
            .order("created_at", { ascending: false });

          if (error || !todas || todas.length === 0) continue;

          const mapaRaices = new Map();
          const idsAEliminar = [];

          todas.forEach(item => {
            const r = String(item.raiz || "").trim();
            if (!r) return;
            const t = item.created_at ? new Date(item.created_at).getTime() : 0;
            if (!t) return;

            if (!mapaRaices.has(r)) {
              mapaRaices.set(r, t);
            } else {
              const tiempoNuevo = mapaRaices.get(r);
              if (Math.abs(tiempoNuevo - t) > 10 * 60 * 1000) {
                if (item.id) idsAEliminar.push(item.id);
              }
            }
          });

          if (idsAEliminar.length > 0) {
            const BATCH_SIZE = 100;
            for (let i = 0; i < idsAEliminar.length; i += BATCH_SIZE) {
              const lote = idsAEliminar.slice(i, i + BATCH_SIZE);
              const { data: delData } = await client
                .from(tabla)
                .delete()
                .in("id", lote)
                .select("id");

              if (Array.isArray(delData)) {
                totalEliminados += delData.length;
              }
            }
          }
        }

        if (totalEliminados > 0) {
          alert(`✅ ¡Depuración completada con éxito!\n\nSe eliminaron ${totalEliminados} registros antiguos. Cada raíz ahora cuenta únicamente con su subida más reciente.`);
          if (typeof window.cargarHistorial === "function") {
            await window.cargarHistorial(true);
          }
          if (typeof cargarEstadisticas === "function") {
            cargarEstadisticas(true);
          }
        } else {
          alert("✅ No se encontraron raíces duplicadas en diferentes fechas. Todas las raíces ya tienen únicamente su versión más reciente.");
        }

      } catch (err) {
        console.error("Error al depurar raíces duplicadas:", err);
        alert("Ocurrió un error al depurar: " + (err.message || err));
      }
    };

    // ==========================================================================
    // SCROLL INFINITO & REALTIME
    // ==========================================================================
    document.addEventListener("DOMContentLoaded", () => {
      const container = document.querySelector("#page-historial div[style*='overflow:auto']");
      if (container) {
        container.addEventListener("scroll", () => {
          const nearBottom = container.scrollTop + container.clientHeight >= container.scrollHeight - 50;
          if (nearBottom) window.cargarHistorial(false);
        });
      }
    });

    if (supabaseClient) {
      supabaseClient
        .channel("realtime-limpiezas-reversiones")
        .on("postgres_changes", { event: "*", schema: "public", table: "limpiezas" }, () => {
          if (typeof window.cargarHistorial === "function") window.cargarHistorial(true);
        })
        .on("postgres_changes", { event: "*", schema: "public", table: "reversiones" }, () => {
          if (typeof window.cargarHistorial === "function") window.cargarHistorial(true);
        })
        .subscribe();
    }

    // Inicialización de Auth y carga inicial
    (async () => {
      if (typeof cargarUsuariosDesdeSupabase === "function") {
        await cargarUsuariosDesdeSupabase();
      }
      await refreshGate();
      await window.cargarHistorial(true);
      window.dispatchEvent(new Event("supabase-ready"));
    })();
  } catch(err) {
    console.error("FATAL ERROR IN SUPABASE.JS:", err);
    window.__supabaseError = (err && (err.stack || err.toString())) || "Unknown error";
  }
})();
