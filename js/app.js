// ============================================================
// CONFIGURACIÓN SUPABASE
// ============================================================
const SUPABASE_URL = 'https://yiyxohiosajqvucntlsi.supabase.co';   
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InlpeXhvaGlvc2FqcXZ1Y250bHNpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYxNjczODcsImV4cCI6MjExMTc0MzM4N30.8PR6cTihI7w7IUD4GTi075Ctwswy6mvSKkEasDIXuq0';                 

const { createClient } = supabase;
const supabaseClient = createClient(SUPABASE_URL, SUPABASE_KEY);

// Nombre de la tabla (cámbialo por tu nombre si lo requiere el profesor)
const TABLA = 'jose_eduardo';
const BUCKET = 'documentos';

// Estado global
let usuarioActual = null;
let archivos = [];
let categoriaActual = 'todos';
let idAEliminar = null;
let modoEdicion = false;

// ============================================================
// UTILIDADES
// ============================================================
function mostrarLoading(show) {
  document.getElementById('loadingOverlay').classList.toggle('d-none', !show);
}

function mostrarError(msg) {
  const el = document.getElementById('authError');
  el.textContent = msg;
  el.classList.remove('d-none');
  setTimeout(() => el.classList.add('d-none'), 5000);
}

function toast(mensaje, tipo = 'success') {
  const container = document.createElement('div');
  container.className = 'position-fixed bottom-0 end-0 p-3';
  container.style.zIndex = 3000;
  container.innerHTML = `
    <div class="toast show align-items-center text-bg-${tipo} border-0" role="alert">
      <div class="d-flex">
        <div class="toast-body">${mensaje}</div>
        <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast"></button>
      </div>
    </div>`;
  document.body.appendChild(container);
  setTimeout(() => container.remove(), 3500);
}

// ============================================================
// SESIONES
// ============================================================
async function verificarSesion() {
  try {
    const { data: { session }, error } = await supabaseClient.auth.getSession();
    if (error) throw error;
    if (session) {
      usuarioActual = session.user;
      mostrarApp();
      await cargarArchivos();
    } else {
      mostrarLogin();
    }
  } catch (err) {
    console.error('Error verificando sesión:', err);
    mostrarLogin();
  }
}

// Escuchar cambios de auth (persistencia automática de Supabase)
supabaseClient.auth.onAuthStateChange((event, session) => {
  if (event === 'SIGNED_IN' && session) {
    usuarioActual = session.user;
    mostrarApp();
    cargarArchivos();
  } else if (event === 'SIGNED_OUT') {
    usuarioActual = null;
    mostrarLogin();
  }
});

function mostrarLogin() {
  document.getElementById('loginSection').style.display = 'flex';
  document.getElementById('appSection').style.display = 'none';
}

function mostrarApp() {
  document.getElementById('loginSection').style.display = 'none';
  document.getElementById('appSection').style.display = 'block';
  document.getElementById('userEmailDisplay').textContent = usuarioActual?.email || '';
  const nombre = usuarioActual?.user_metadata?.nombre || usuarioActual?.email?.split('@')[0] || 'Estudiante';
  document.getElementById('nombreAlumno').textContent = nombre;
}

// Login
document.getElementById('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  mostrarLoading(true);
  try {
    const email = document.getElementById('loginEmail').value.trim();
    const password = document.getElementById('loginPassword').value;
    const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (error) throw error;
    toast('Sesión iniciada correctamente');
  } catch (err) {
    mostrarError(err.message || 'Error al iniciar sesión');
  } finally {
    mostrarLoading(false);
  }
});

// Registro
document.getElementById('registerForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  mostrarLoading(true);
  try {
    const nombre = document.getElementById('regNombre').value.trim();
    const email = document.getElementById('regEmail').value.trim();
    const password = document.getElementById('regPassword').value;
    const { data, error } = await supabaseClient.auth.signUp({
      email,
      password,
      options: { data: { nombre } }
    });
    if (error) throw error;
    toast('Cuenta creada. Revisa tu correo si es necesario confirmar.', 'info');
    document.querySelector('[data-bs-target="#loginTab"]').click();
  } catch (err) {
    mostrarError(err.message || 'Error al registrarse');
  } finally {
    mostrarLoading(false);
  }
});

// Cerrar sesión
async function cerrarSesion() {
  mostrarLoading(true);
  try {
    const { error } = await supabaseClient.auth.signOut();
    if (error) throw error;
    toast('Sesión cerrada');
  } catch (err) {
    toast(err.message, 'danger');
  } finally {
    mostrarLoading(false);
  }
}

// ============================================================
// PETICIONES A LA BASE DE DATOS Y STORAGE (async/await)
// ============================================================
async function cargarArchivos() {
  if (!usuarioActual) return;
  mostrarLoading(true);
  try {
    const { data, error } = await supabaseClient
      .from(TABLA)
      .select('*')
      .eq('user_id', usuarioActual.id)
      .order('created_at', { ascending: false });

    if (error) throw error;
    archivos = data || [];
    renderArchivos();
  } catch (err) {
    console.error(err);
    toast('Error al cargar archivos: ' + err.message, 'danger');
  } finally {
    mostrarLoading(false);
  }
}

async function guardarArchivo(e) {
  e.preventDefault();
  if (!usuarioActual) return;

  const id = document.getElementById('archivoId').value;
  const nombre = document.getElementById('nombreArchivo').value.trim();
  const tipo = document.getElementById('tipoDocumento').value;
  const categoria = document.getElementById('categoria').value;
  const descripcion = document.getElementById('descripcion').value.trim();
  const fileInput = document.getElementById('inputArchivo');
  const file = fileInput.files[0];

  mostrarLoading(true);
  try {
    let file_path = null;
    let file_url = null;

    // Subir archivo si hay uno nuevo
    if (file) {
      const ext = file.name.split('.').pop();
      const path = `${usuarioActual.id}/${Date.now()}_${Math.random().toString(36).slice(2)}.${ext}`;
      const { error: uploadError } = await supabaseClient.storage
        .from(BUCKET)
        .upload(path, file, { upsert: false });

      if (uploadError) throw uploadError;

      const { data: urlData } = supabaseClient.storage.from(BUCKET).getPublicUrl(path);
      file_path = path;
      file_url = urlData.publicUrl;
    }

    if (modoEdicion && id) {
      // Actualizar registro
      const updateData = {
        nombre,
        tipo_documento: tipo,
        categoria,
        descripcion,
        updated_at: new Date().toISOString()
      };
      if (file_path) {
        updateData.file_path = file_path;
        updateData.file_url = file_url;
      }
      const { error } = await supabaseClient
        .from(TABLA)
        .update(updateData)
        .eq('id', id)
        .eq('user_id', usuarioActual.id);
      if (error) throw error;
      toast('Archivo actualizado');
    } else {
      // Insertar nuevo
      if (!file) {
        toast('Debes seleccionar un archivo', 'warning');
        mostrarLoading(false);
        return;
      }
      const { error } = await supabaseClient
        .from(TABLA)
        .insert({
          user_id: usuarioActual.id,
          nombre,
          tipo_documento: tipo,
          categoria,
          descripcion,
          file_path,
          file_url
        });
      if (error) throw error;
      toast('Archivo subido correctamente');
    }

    bootstrap.Modal.getInstance(document.getElementById('modalSubir')).hide();
    document.getElementById('formArchivo').reset();
    document.getElementById('archivoId').value = '';
    modoEdicion = false;
    await cargarArchivos();
  } catch (err) {
    console.error(err);
    toast('Error: ' + err.message, 'danger');
  } finally {
    mostrarLoading(false);
  }
}

async function eliminarArchivo() {
  if (!idAEliminar || !usuarioActual) return;
  mostrarLoading(true);
  try {
    const archivo = archivos.find(a => a.id === idAEliminar);
    if (archivo?.file_path) {
      await supabaseClient.storage.from(BUCKET).remove([archivo.file_path]);
    }
    const { error } = await supabaseClient
      .from(TABLA)
      .delete()
      .eq('id', idAEliminar)
      .eq('user_id', usuarioActual.id);
    if (error) throw error;
    toast('Archivo eliminado');
    bootstrap.Modal.getInstance(document.getElementById('modalConfirmar')).hide();
    await cargarArchivos();
  } catch (err) {
    toast('Error al eliminar: ' + err.message, 'danger');
  } finally {
    mostrarLoading(false);
    idAEliminar = null;
  }
}

// ============================================================
// UI / RENDER
// ============================================================
function renderArchivos() {
  let filtrados = archivos;
  if (categoriaActual !== 'todos') {
    filtrados = archivos.filter(a => a.categoria === categoriaActual);
  }
  const termino = document.getElementById('buscador').value.toLowerCase().trim();
  if (termino) {
    filtrados = filtrados.filter(a =>
      (a.nombre || '').toLowerCase().includes(termino) ||
      (a.tipo_documento || '').toLowerCase().includes(termino) ||
      (a.descripcion || '').toLowerCase().includes(termino)
    );
  }

  const contenedor = document.getElementById('listaArchivos');
  const sinArchivos = document.getElementById('sinArchivos');
  document.getElementById('contadorArchivos').textContent =
    `${filtrados.length} archivo${filtrados.length !== 1 ? 's' : ''}`;

  if (filtrados.length === 0) {
    contenedor.innerHTML = '';
    sinArchivos.classList.remove('d-none');
    return;
  }
  sinArchivos.classList.add('d-none');

  contenedor.innerHTML = filtrados.map(a => {
    const icono = iconoPorTipo(a.tipo_documento);
    const color = colorPorCategoria(a.categoria);
    return `
      <div class="col-12 col-md-6 col-xl-4">
        <div class="card file-card h-100 shadow-sm">
          <div class="card-body">
            <div class="d-flex gap-3">
              <div class="file-icon bg-${color}-subtle text-${color}">
                <i class="bi ${icono}"></i>
              </div>
              <div class="flex-grow-1 overflow-hidden">
                <h6 class="mb-1 text-truncate" title="${a.nombre}">${a.nombre}</h6>
                <span class="badge bg-${color} badge-categoria">${a.tipo_documento || '—'}</span>
                <span class="badge bg-secondary badge-categoria ms-1">${a.categoria}</span>
                ${a.descripcion ? `<p class="small text-muted mt-1 mb-0 text-truncate">${a.descripcion}</p>` : ''}
                <small class="text-muted d-block mt-1">${formatearFecha(a.created_at)}</small>
              </div>
            </div>
          </div>
          <div class="card-footer bg-transparent border-0 pt-0 d-flex gap-1 justify-content-end">
            ${a.file_url ? `<a href="${a.file_url}" target="_blank" class="btn btn-sm btn-outline-primary" title="Ver"><i class="bi bi-eye"></i></a>` : ''}
            <button class="btn btn-sm btn-outline-secondary" onclick="editarArchivo('${a.id}')" title="Editar"><i class="bi bi-pencil"></i></button>
            <button class="btn btn-sm btn-outline-danger" onclick="prepararEliminar('${a.id}')" title="Eliminar"><i class="bi bi-trash"></i></button>
          </div>
        </div>
      </div>`;
  }).join('');
}

function iconoPorTipo(tipo) {
  const map = {
    'INE': 'bi-person-vcard',
    'CURP': 'bi-card-text',
    'ACTA DE NACIMIENTO': 'bi-file-earmark-person',
    'CURSOS': 'bi-journal-bookmark',
    'CV': 'bi-file-earmark-person',
    'TÍTULOS': 'bi-award',
    'CEDULAS PROFESIONALES': 'bi-patch-check',
    'RECIBOS DE LUZ': 'bi-lightning',
    'RECIBOS DE TELÉFONO': 'bi-telephone'
  };
  return map[tipo] || 'bi-file-earmark';
}

function colorPorCategoria(cat) {
  const map = {
    'Documentos Privados': 'danger',
    'Cursos de Actualización': 'info',
    'Documentos Académicos': 'primary',
    'Documentos Familiares': 'success'
  };
  return map[cat] || 'secondary';
}

function formatearFecha(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('es-MX', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
}

function filtrarCategoria(cat) {
  categoriaActual = cat;
  document.querySelectorAll('.sidebar .nav-link').forEach(el => {
    el.classList.toggle('active', el.dataset.categoria === cat);
  });
  document.getElementById('tituloSeccion').textContent =
    cat === 'todos' ? 'Todos los archivos' : cat;
  renderArchivos();
  // Cerrar sidebar en móvil
  document.getElementById('sidebar').classList.remove('show');
  document.getElementById('sidebarOverlay').classList.remove('show');
}

function buscarArchivos() {
  renderArchivos();
}

function editarArchivo(id) {
  const a = archivos.find(x => x.id === id);
  if (!a) return;
  modoEdicion = true;
  document.getElementById('modalTitulo').textContent = 'Editar documento';
  document.getElementById('archivoId').value = a.id;
  document.getElementById('nombreArchivo').value = a.nombre || '';
  document.getElementById('tipoDocumento').value = a.tipo_documento || '';
  document.getElementById('categoria').value = a.categoria || 'Documentos Privados';
  document.getElementById('descripcion').value = a.descripcion || '';
  document.getElementById('campoArchivo').querySelector('label').textContent =
    'Reemplazar archivo (opcional)';
  document.getElementById('inputArchivo').required = false;
  new bootstrap.Modal(document.getElementById('modalSubir')).show();
}

function prepararEliminar(id) {
  idAEliminar = id;
  new bootstrap.Modal(document.getElementById('modalConfirmar')).show();
}

// Event listeners del modal
document.getElementById('modalSubir').addEventListener('show.bs.modal', () => {
  if (!modoEdicion) {
    document.getElementById('modalTitulo').textContent = 'Subir documento';
    document.getElementById('formArchivo').reset();
    document.getElementById('archivoId').value = '';
    document.getElementById('campoArchivo').querySelector('label').textContent =
      'Archivo (PDF, imagen, etc.) *';
    document.getElementById('inputArchivo').required = true;
  }
});

document.getElementById('modalSubir').addEventListener('hidden.bs.modal', () => {
  modoEdicion = false;
});

document.getElementById('formArchivo').addEventListener('submit', guardarArchivo);
document.getElementById('btnConfirmarEliminar').addEventListener('click', eliminarArchivo);

// Sidebar móvil
document.getElementById('sidebarToggle').addEventListener('click', () => {
  document.getElementById('sidebar').classList.toggle('show');
  document.getElementById('sidebarOverlay').classList.toggle('show');
});

document.getElementById('sidebarOverlay').addEventListener('click', () => {
  document.getElementById('sidebar').classList.remove('show');
  document.getElementById('sidebarOverlay').classList.remove('show');
});

// Iniciar la aplicación
verificarSesion();
