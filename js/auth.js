// ==========================================
// SISTEMA DE USUARIOS, LOGIN, REGISTRO Y ADMIN (Tabla: usuarios_limpiezas)
// ==========================================

const STORAGE_KEY_AUTH = "sesionLimpiezas_v1";
const STORAGE_KEY_USERS = "usuariosLimpiezas_v1";
const TABLA_USUARIOS = "usuarios_limpiezas";

const USUARIOS_INICIALES = [
  { id: "87b58779-fee0-45ed-8e32-f7357c27b020", usuario: "aa2000284", nombre: "Adriel Arias Torres",          password: "Juegos+11", rol: "solicitante", activo: true },
  { id: "84ef032e-2352-4c11-a3bf-0b2dd8faeaca", usuario: "er204206",  nombre: "Fabricio Rivera Duarte",       password: "Juegos+11", rol: "solicitante", activo: true },
  { id: "jj2001400",                            usuario: "jj2001400", nombre: "Usuario JJ2001400",            password: "Juegos+11", rol: "solicitante", activo: true },
  { id: "8d7d8fd3-0d90-4c5b-9085-9e0c0ee61472", usuario: "sr2000287", nombre: "Sebastian Rodriguez Rodriguez",password: "Juegos+11", rol: "solicitante", activo: true },
  { id: "ac35918f-b023-4a1a-a0e3-6195ce1fe872", usuario: "eh15359",   nombre: "Enoc Herrera Badilla",         password: "Juegos+11", rol: "solicitante", activo: true },
  { id: "b520b6da-58b0-4e72-bf16-45f4fb63f4f1", usuario: "mc2000283", nombre: "María José Chavarría Abarca",  password: "Juegos+11", rol: "solicitante", activo: true },
  { id: "e8268d05-5fa8-4f44-a7fb-0c924668ab6f", usuario: "cm088320",  nombre: "Cristofer Mora",               password: "Juegos+11", rol: "editor",      activo: true }
];

function normalizarStr(txt) {
  return String(txt || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function notificar(tipo, titulo, mensaje) {
  if (typeof showToast === "function") {
    showToast(tipo, titulo, mensaje);
  } else {
    console.log(`[${tipo}] ${titulo}: ${mensaje}`);
  }
}

function guardarAuthLocalSeguro(clave, valor) {
  try {
    if (valor === null || valor === undefined) {
      localStorage.removeItem(clave);
    } else {
      localStorage.setItem(clave, typeof valor === "string" ? valor : JSON.stringify(valor));
    }
  } catch (e) {
    console.warn(`Aviso: No se pudo guardar ${clave} en localStorage:`, e);
  }
}

let listaUsuarios = [...USUARIOS_INICIALES];
try {
  const guardados = localStorage.getItem(STORAGE_KEY_USERS);
  if (guardados) {
    const parsed = JSON.parse(guardados);
    if (Array.isArray(parsed) && parsed.length > 0) {
      listaUsuarios = parsed;
    }
  }
} catch (e) {
  listaUsuarios = [...USUARIOS_INICIALES];
}

let usuarioLogueado = null;
try {
  const auth = localStorage.getItem(STORAGE_KEY_AUTH) || sessionStorage.getItem(STORAGE_KEY_AUTH);
  if (auth) usuarioLogueado = JSON.parse(auth) || null;
} catch (e) {
  usuarioLogueado = null;
}
window.usuarioLogueado = usuarioLogueado;
if (usuarioLogueado && usuarioLogueado.usuario) {
  window.currentUserTag = usuarioLogueado.usuario;
  try { localStorage.setItem("userTag", usuarioLogueado.usuario); } catch(e) {}
}

async function cargarUsuariosDesdeSupabase() {
  const client = window.supabaseClient || window.supabase;
  if (!client) return;
  try {
    const { data, error } = await client.from(TABLA_USUARIOS).select("*").order("usuario", { ascending: true });
    if (!error && Array.isArray(data) && data.length > 0) {
      listaUsuarios = data.map(u => ({
        id: u.id,
        usuario: (u.usuario || "").trim().toLowerCase(),
        nombre: u.nombre || u.usuario,
        password: u.password || "Juegos+11",
        rol: u.rol || "solicitante",
        activo: u.activo !== false
      }));
      guardarAuthLocalSeguro(STORAGE_KEY_USERS, listaUsuarios);

      // Refrescar sesión activa si existe
      if (usuarioLogueado) {
        const match = listaUsuarios.find(u => u.usuario === usuarioLogueado.usuario);
        if (match) {
          usuarioLogueado = match;
          window.usuarioLogueado = usuarioLogueado;
          guardarAuthLocalSeguro(STORAGE_KEY_AUTH, usuarioLogueado);
          actualizarUIUsuario();
        }
      }
    }
  } catch (err) {
    console.warn("Aviso cargando usuarios desde Supabase (usando lista local):", err);
  }
}

function esEditor() {
  return usuarioLogueado && (usuarioLogueado.rol === "editor" || usuarioLogueado.rol === "admin");
}

function cambiarTabLogin(tab) {
  const btnIngreso = document.getElementById("tabLoginIngreso");
  const btnRegistro = document.getElementById("tabLoginRegistro");
  const formIngreso = document.getElementById("formIngreso");
  const formRegistro = document.getElementById("formRegistro");

  if (tab === "ingreso") {
    if (btnIngreso) btnIngreso.classList.add("active");
    if (btnRegistro) btnRegistro.classList.remove("active");
    if (formIngreso) formIngreso.style.display = "block";
    if (formRegistro) formRegistro.style.display = "none";
  } else {
    if (btnIngreso) btnIngreso.classList.remove("active");
    if (btnRegistro) btnRegistro.classList.add("active");
    if (formIngreso) formIngreso.style.display = "none";
    if (formRegistro) formRegistro.style.display = "block";
  }
}

function togglePasswordVisibilidad(inputId, iconElem) {
  const input = document.getElementById(inputId);
  if (!input) return;
  if (input.type === "password") {
    input.type = "text";
    if (iconElem) iconElem.textContent = "🙈";
  } else {
    input.type = "password";
    if (iconElem) iconElem.textContent = "👁️";
  }
}

function mostrarErrorLogin(mensaje) {
  const fb = document.getElementById("loginFeedback");
  if (fb) {
    fb.style.display = "block";
    fb.style.background = "rgba(211, 47, 47, 0.25)";
    fb.style.border = "1px solid #d32f2f";
    fb.style.color = "#ff8a80";
    fb.innerHTML = `⚠️ ${mensaje}`;
  }
  notificar("error", "Acceso Inválido", mensaje);
}

async function ejecutarLogin() {
  const fb = document.getElementById("loginFeedback");
  if (fb) fb.style.display = "none";

  let userInput = (document.getElementById("txtLoginUser")?.value || "").trim().toLowerCase();
  const passInput = (document.getElementById("txtLoginPass")?.value || "").trim();

  // Quitar @sistema.local si alguien lo escribe por costumbre
  if (userInput.includes("@")) {
    userInput = userInput.split("@")[0];
  }

  if (!userInput || !passInput) {
    mostrarErrorLogin("Por favor ingresa tu usuario y tu contraseña.");
    return;
  }

  const userNorm = normalizarStr(userInput);
  const passNorm = normalizarStr(passInput);

  let usuarioValido = null;
  const client = window.supabaseClient || window.supabase;

  if (client) {
    try {
      const { data, error } = await client
        .from(TABLA_USUARIOS)
        .select("*")
        .eq("activo", true);

      if (!error && Array.isArray(data) && data.length > 0) {
        const u = data.find(item => {
          const uMatch = normalizarStr(item.usuario) === userNorm || normalizarStr(item.nombre) === userNorm;
          const pMatch = item.password === passInput || normalizarStr(item.password) === passNorm;
          return uMatch && pMatch;
        });
        if (u) {
          usuarioValido = {
            id: u.id,
            usuario: (u.usuario || "").trim().toLowerCase(),
            nombre: u.nombre || u.usuario,
            rol: u.rol || "solicitante",
            activo: true
          };
        }
      }
    } catch (e) {
      console.warn("Error validando en Supabase:", e);
    }
  }

  // Respaldo en lista local (los 7 usuarios)
  if (!usuarioValido) {
    const localUser = listaUsuarios.find(u => {
      if (!u.activo) return false;
      const uMatch = normalizarStr(u.usuario) === userNorm || normalizarStr(u.nombre) === userNorm;
      const pMatch = u.password === passInput || normalizarStr(u.password) === passNorm;
      return uMatch && pMatch;
    });
    if (localUser) {
      usuarioValido = { ...localUser };
    }
  }

  if (!usuarioValido) {
    mostrarErrorLogin("Usuario o contraseña incorrectos. Verifica tus datos.");
    return;
  }

  usuarioLogueado = usuarioValido;
  window.usuarioLogueado = usuarioLogueado;
  window.currentUserTag = usuarioLogueado.usuario;
  try { localStorage.setItem("userTag", usuarioLogueado.usuario); } catch(e) {}

  const chkRecordar = document.getElementById("chkRecordarSesion");
  const recordar = chkRecordar ? chkRecordar.checked : true;
  if (recordar) {
    guardarAuthLocalSeguro(STORAGE_KEY_AUTH, usuarioLogueado);
  } else {
    try { sessionStorage.setItem(STORAGE_KEY_AUTH, JSON.stringify(usuarioLogueado)); } catch (e) {}
  }

  if (fb) {
    fb.style.display = "block";
    fb.style.background = "rgba(46, 125, 50, 0.25)";
    fb.style.border = "1px solid #4caf50";
    fb.style.color = "#a5d6a7";
    fb.innerHTML = `✅ ¡Bienvenido(a), <strong>${usuarioLogueado.nombre}</strong>!`;
  }

  setTimeout(() => {
    const modal = document.getElementById("modalLogin");
    if (modal) modal.style.display = "none";
    if (fb) fb.style.display = "none";
    actualizarUIUsuario();
    notificar("success", "Sesión Iniciada", `Bienvenido(a), <strong>${usuarioLogueado.nombre}</strong> (${usuarioLogueado.usuario}).`);
    if (typeof window.cargarHistorial === "function") {
      window.cargarHistorial(true);
    }
  }, 250);
}

async function ejecutarRegistro() {
  const nombre = (document.getElementById("txtRegNombre")?.value || "").trim();
  let user = (document.getElementById("txtRegUser")?.value || "").trim().toLowerCase();
  const pass = (document.getElementById("txtRegPass")?.value || "").trim();

  if (user.includes("@")) user = user.split("@")[0];

  if (!nombre || !user || !pass) {
    notificar("warning", "Campos Requeridos", "Completa todos los campos para crear tu cuenta.");
    return;
  }

  const existeLocal = listaUsuarios.some(u => u.usuario === user);
  if (existeLocal) {
    notificar("error", "Usuario Existente", "Ese código de usuario ya está registrado.");
    return;
  }

  const nuevoUsuario = {
    usuario: user,
    nombre: nombre,
    password: pass,
    rol: "solicitante",
    activo: true
  };

  const client = window.supabaseClient || window.supabase;
  if (client) {
    try {
      const { data, error } = await client.from(TABLA_USUARIOS).insert({
        usuario: user,
        nombre: nombre,
        password: pass,
        rol: "solicitante",
        activo: true
      }).select().maybeSingle();

      if (error) {
        notificar("error", "Error Supabase", error.message);
        return;
      }
      if (data && data.id) {
        nuevoUsuario.id = data.id;
      }
    } catch (err) {
      console.error(err);
    }
  }

  listaUsuarios.push(nuevoUsuario);
  guardarAuthLocalSeguro(STORAGE_KEY_USERS, listaUsuarios);

  usuarioLogueado = nuevoUsuario;
  window.usuarioLogueado = usuarioLogueado;
  window.currentUserTag = usuarioLogueado.usuario;
  try { localStorage.setItem("userTag", usuarioLogueado.usuario); } catch(e) {}
  guardarAuthLocalSeguro(STORAGE_KEY_AUTH, usuarioLogueado);

  const modal = document.getElementById("modalLogin");
  if (modal) modal.style.display = "none";
  actualizarUIUsuario();
  notificar("success", "Cuenta Creada", `¡Bienvenido(a), <strong>${nombre}</strong>!`);
  if (typeof window.cargarHistorial === "function") {
    window.cargarHistorial(true);
  }
}

function cerrarSesionUsuario() {
  usuarioLogueado = null;
  window.usuarioLogueado = null;
  window.currentUserTag = "";
  try { localStorage.removeItem("userTag"); } catch(e) {}
  guardarAuthLocalSeguro(STORAGE_KEY_AUTH, null);
  try { sessionStorage.removeItem(STORAGE_KEY_AUTH); } catch (e) {}

  const txtUser = document.getElementById("txtLoginUser");
  const txtPass = document.getElementById("txtLoginPass");
  if (txtUser) txtUser.value = "";
  if (txtPass) txtPass.value = "";

  const fb = document.getElementById("loginFeedback");
  if (fb) fb.style.display = "none";

  const modal = document.getElementById("modalLogin");
  if (modal) modal.style.display = "flex";
  cambiarTabLogin('ingreso');
  actualizarUIUsuario();
  notificar("info", "Sesión Cerrada", "Has salido del sistema.");
}

function actualizarUIUsuario() {
  const sidebarBtnAdmin = document.getElementById("sidebarBtnAdmin");
  const btnLogoutSidebar = document.getElementById("sidebarBtnLogout");

  if (!usuarioLogueado) {
    if (sidebarBtnAdmin) sidebarBtnAdmin.style.display = "none";
    if (btnLogoutSidebar) btnLogoutSidebar.style.display = "none";
  } else {
    if (btnLogoutSidebar) btnLogoutSidebar.style.display = "flex";
    if (esEditor()) {
      if (sidebarBtnAdmin) sidebarBtnAdmin.style.display = "flex";
    } else {
      if (sidebarBtnAdmin) sidebarBtnAdmin.style.display = "none";
    }
  }
}

// ==========================================
// ADMINISTRACIÓN DE USUARIOS (SOLO EDITORES/ADMIN)
// ==========================================
function abrirModalAdminUsuarios() {
  if (!esEditor()) {
    notificar("error", "Acceso Restringido", "Solo editores pueden gestionar usuarios.");
    return;
  }
  cargarUsuariosDesdeSupabase().then(() => renderizarListaUsuariosAdminUI());
  renderizarListaUsuariosAdminUI();
  const m = document.getElementById("modalAdminUsuarios");
  if (m) m.style.display = "flex";
}

function cerrarModalAdminUsuarios() {
  const m = document.getElementById("modalAdminUsuarios");
  if (m) m.style.display = "none";
}

function editarUsuarioDesdeAdmin(usuario) {
  const u = listaUsuarios.find(item => item.usuario === usuario);
  if (!u) return;
  const inpUser = document.getElementById("txtAdminNuevoUser");
  const inpNombre = document.getElementById("txtAdminNuevoNombre");
  const inpPass = document.getElementById("txtAdminNuevoPass");
  const selRol = document.getElementById("selAdminNuevoRol");

  if (inpUser) inpUser.value = u.usuario;
  if (inpNombre) inpNombre.value = u.nombre;
  if (inpPass) inpPass.value = u.password || "";
  if (selRol) selRol.value = u.rol || "solicitante";

  if (inpNombre) inpNombre.focus();
}

function renderizarListaUsuariosAdminUI() {
  const container = document.getElementById("listaUsuariosAdminUI");
  if (!container) return;
  container.innerHTML = "";

  listaUsuarios.forEach((u, idx) => {
    const item = document.createElement("div");
    item.style = "display: flex; justify-content: space-between; align-items: center; padding: 8px; border-bottom: 1px solid rgba(255,255,255,0.1); font-size: 0.85rem; gap: 8px;";
    item.innerHTML = `
      <div style="flex:1; min-width:0;">
        <strong>${u.nombre}</strong> <span style="color:#aaa;">(${u.usuario})</span>
        <div>
          <span class="role-badge ${u.rol==='editor'||u.rol==='admin'?'role-editor':'role-reader'}" style="font-size:0.68rem;">${u.rol}</span>
          · Clave: <code style="color:#81c784;">${u.password}</code>
        </div>
      </div>
      <div style="display: flex; gap: 4px; flex-shrink:0;">
        <button type="button" onclick="editarUsuarioDesdeAdmin('${u.usuario}')" title="Editar usuario" style="padding: 4px 8px; font-size: 0.75rem; border: 1px solid #38bdf8; background: rgba(56,189,248,0.15); color: #38bdf8; border-radius: 4px; cursor: pointer;">✏️ Editar</button>
        <button type="button" onclick="cambiarRolUsuario('${u.usuario}', '${u.rol==='editor'?'solicitante':'editor'}')" style="padding: 4px 8px; font-size: 0.75rem; border: 1px solid #777; background: #2a2a3a; color: #fff; border-radius: 4px; cursor: pointer;">${u.rol==='editor'?'Hacer Agente':'Hacer Editor'}</button>
        <button type="button" onclick="eliminarUsuarioAdmin(${idx})" title="Eliminar usuario" style="padding: 4px 8px; font-size: 0.75rem; border: none; background: #d32f2f; color: #fff; border-radius: 4px; cursor: pointer;">🗑️</button>
      </div>
    `;
    container.appendChild(item);
  });
}

async function guardarUsuarioDesdeAdmin() {
  let user = (document.getElementById("txtAdminNuevoUser")?.value || "").trim().toLowerCase();
  if (user.includes("@")) user = user.split("@")[0];
  const nombre = (document.getElementById("txtAdminNuevoNombre")?.value || "").trim();
  const pass = (document.getElementById("txtAdminNuevoPass")?.value || "").trim();
  const rol = document.getElementById("selAdminNuevoRol")?.value || "solicitante";

  if (!user || !nombre || !pass) {
    notificar("warning", "Faltan Datos", "Ingresa usuario, nombre y contraseña.");
    return;
  }

  const idx = listaUsuarios.findIndex(u => u.usuario === user);
  if (idx !== -1) {
    listaUsuarios[idx].nombre = nombre;
    listaUsuarios[idx].password = pass;
    listaUsuarios[idx].rol = rol;
  } else {
    listaUsuarios.push({ usuario: user, nombre: nombre, password: pass, rol: rol, activo: true });
  }

  const client = window.supabaseClient || window.supabase;
  if (client) {
    try {
      await client.from(TABLA_USUARIOS).upsert({
        usuario: user,
        nombre: nombre,
        password: pass,
        rol: rol,
        activo: true
      }, { onConflict: "usuario" });
    } catch (e) {
      console.warn("Error guardando en Supabase:", e);
    }
  }

  guardarAuthLocalSeguro(STORAGE_KEY_USERS, listaUsuarios);
  renderizarListaUsuariosAdminUI();
  actualizarUIUsuario();

  if (document.getElementById("txtAdminNuevoUser")) document.getElementById("txtAdminNuevoUser").value = "";
  if (document.getElementById("txtAdminNuevoNombre")) document.getElementById("txtAdminNuevoNombre").value = "";
  if (document.getElementById("txtAdminNuevoPass")) document.getElementById("txtAdminNuevoPass").value = "";

  notificar("success", "Usuario Guardado", `Se actualizaron las credenciales de: <strong>${nombre}</strong> (${user}).`);
}

async function cambiarRolUsuario(usuario, nuevoRol) {
  const item = listaUsuarios.find(u => u.usuario === usuario);
  if (item) {
    item.rol = nuevoRol;
    const client = window.supabaseClient || window.supabase;
    if (client) {
      await client.from(TABLA_USUARIOS).update({ rol: nuevoRol }).eq("usuario", usuario);
    }
    guardarAuthLocalSeguro(STORAGE_KEY_USERS, listaUsuarios);
    renderizarListaUsuariosAdminUI();
    actualizarUIUsuario();
    notificar("info", "Rol Actualizado", `${usuario} ahora es <strong>${nuevoRol}</strong>.`);
  }
}

async function eliminarUsuarioAdmin(index) {
  const u = listaUsuarios[index];
  if (!u) return;
  if (usuarioLogueado && u.usuario === usuarioLogueado.usuario) {
    notificar("error", "Acción Bloqueada", "No puedes eliminar tu propio usuario activo.");
    return;
  }
  const confirmar = confirm(`¿Estás seguro de que deseas eliminar al usuario ${u.usuario} (${u.nombre})?`);
  if (!confirmar) return;

  const client = window.supabaseClient || window.supabase;
  if (client) {
    await client.from(TABLA_USUARIOS).delete().eq("usuario", u.usuario);
  }
  listaUsuarios.splice(index, 1);
  guardarAuthLocalSeguro(STORAGE_KEY_USERS, listaUsuarios);
  renderizarListaUsuariosAdminUI();
  notificar("info", "Usuario Eliminado", `Se borró la cuenta de ${u.usuario}.`);
}

// Exponer funciones globales
window.cambiarTabLogin = cambiarTabLogin;
window.togglePasswordVisibilidad = togglePasswordVisibilidad;
window.ejecutarLogin = ejecutarLogin;
window.ejecutarRegistro = ejecutarRegistro;
window.cerrarSesionUsuario = cerrarSesionUsuario;
window.actualizarUIUsuario = actualizarUIUsuario;
window.abrirModalAdminUsuarios = abrirModalAdminUsuarios;
window.cerrarModalAdminUsuarios = cerrarModalAdminUsuarios;
window.editarUsuarioDesdeAdmin = editarUsuarioDesdeAdmin;
window.guardarUsuarioDesdeAdmin = guardarUsuarioDesdeAdmin;
window.cambiarRolUsuario = cambiarRolUsuario;
window.eliminarUsuarioAdmin = eliminarUsuarioAdmin;
window.cargarUsuariosDesdeSupabase = cargarUsuariosDesdeSupabase;

// Inicialización de sesión al cargar script
document.addEventListener("DOMContentLoaded", () => {
  cargarUsuariosDesdeSupabase();
  if (usuarioLogueado) {
    const modal = document.getElementById("modalLogin");
    if (modal) modal.style.display = "none";
    actualizarUIUsuario();
  } else {
    const modal = document.getElementById("modalLogin");
    if (modal) modal.style.display = "flex";
    cambiarTabLogin('ingreso');
    actualizarUIUsuario();
  }
});
