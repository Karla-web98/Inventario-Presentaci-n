"use strict";

import {
    listarContenedores,
    buscarContenedor,
    editarContenedor,
    eliminarContenedor
} from "../api/contenedores.js";

import { prepararFotografias } from "../api/fotos.js";

const $ = selector => document.querySelector(selector);
let paginaActual = 1;
const REGISTROS_POR_PAGINA = 15;
let registrosHistorial = null;
export function establecerRegistrosHistorial(registros) {
    registrosHistorial = Array.isArray(registros) ? registros : [];
}

function claseEstado(estado) {
    return String(estado || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/\s+/g, "-");
}

function escaparHTML(valor) {
    return String(valor ?? "").replace(/[&<>"']/g, caracter => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[caracter]);
}

function normalizarTexto(valor) {
    return String(valor ?? "")
        .trim()
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");
}

function actualizarOpciones(select, registros, campo, textoInicial) {
    const valorActual = select.value;

    const valores = [...new Set(
        registros
            .map(registro => String(registro[campo] ?? "").trim())
            .filter(Boolean)
    )].sort((a, b) => a.localeCompare(b, "es"));

    select.innerHTML = "";

    const opcionInicial = document.createElement("option");
    opcionInicial.value = "";
    opcionInicial.textContent = textoInicial;
    select.appendChild(opcionInicial);

    valores.forEach(valor => {
        const opcion = document.createElement("option");
        opcion.value = valor;
        opcion.textContent = valor;
        select.appendChild(opcion);
    });

    if (valores.includes(valorActual)) {
        select.value = valorActual;
    }
}

function obtenerFechaISO(registro) {
    const fecha = String(registro.fecha || "").trim();

    // Formato día/mes/año, por ejemplo 19/11/2026
    const formatoMX = fecha.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);

    if (formatoMX) {
        const [, dia, mes, anio] = formatoMX;

        return `${anio}-${mes.padStart(2, "0")}-${dia.padStart(2, "0")}`;
    }

    // Formato ISO, por ejemplo 2026-11-19
    const formatoISO = fecha.match(/^(\d{4})-(\d{2})-(\d{2})/);

    if (formatoISO) {
        return `${formatoISO[1]}-${formatoISO[2]}-${formatoISO[3]}`;
    }

    // Respaldo por si el registro no tiene fecha visible.
    const fechaRegistro = String(registro.fechaRegistro || "");

    const respaldoISO = fechaRegistro.match(/^(\d{4})-(\d{2})-(\d{2})/);

    return respaldoISO
        ? `${respaldoISO[1]}-${respaldoISO[2]}-${respaldoISO[3]}`
        : "";
}

function formatearUltimaModificacion(fecha) {
    if (!fecha) {
        return "Sin modificaciones";
    }

    const fechaModificacion = new Date(fecha);

    if (Number.isNaN(fechaModificacion.getTime())) {
        return "Sin modificaciones";
    }

    return fechaModificacion.toLocaleString("es-MX", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false
    });
}

function crearTabla(registros) {
    if (registros.length === 0) {
        return '<p class="empty-state">No se encontraron registros.</p>';
    }

    const filas = registros.map(registro => `
        <tr>
            <td><strong>${escaparHTML(registro.numero)}</strong></td>
            <td>${escaparHTML(registro.carrier)}</td>
            <td>
                <span class="status-pill ${claseEstado(registro.estado)}">
                    ${escaparHTML(registro.estado)}
                </span>
            </td>
            <td>${escaparHTML(registro.ubicacion)}</td>
            <td>${escaparHTML(registro.spot || "Sin Spot")}</td>
            <td>${escaparHTML(registro.patio)}</td>
            <td>
            ${escaparHTML(registro.fecha)}
            ${escaparHTML(registro.hora)}
</td>
<td>
    ${escaparHTML(
        formatearUltimaModificacion(registro.ultimaModificacion)
    )}
</td>
        <td>
    <div class="inventory-actions">
                    <button
                        type="button"
                        class="table-action"
                        data-detail="${escaparHTML(registro.id)}"
                    >
                        Consultar
                    </button>
                    <button
                        type="button"
                        class="table-action"
                        data-edit="${escaparHTML(registro.id)}"
                    >
                        Editar
                    </button>
                    <button
                        type="button"
                        class="btn-delete"
                        data-delete="${escaparHTML(registro.id)}"
                    >
                        Eliminar
                    </button>
                </div>
            </td>
        </tr>
    `).join("");

    return `
        <table class="data-table">
            <thead>
                <tr>
                    <th>CAJA</th>
                    <th>CARRIER</th>
                    <th>STATUS</th>
                    <th>UBICACIÓN</th>
                    <th>SPOT</th>
                    <th>PATIO</th>
                    <th>FECHA</th>
                    <th>ÚLTIMA MODIFICACIÓN</th>
                    <th>ACCIONES</th>
                </tr>
            </thead>
            <tbody>${filas}</tbody>
        </table>
    `;
}

    export async function renderizarHistorial(forzarActualizacion = true) {
    if (registrosHistorial === null || forzarActualizacion) {
        registrosHistorial = await listarContenedores();
    }

    const registros = registrosHistorial;

    actualizarOpciones(
        $("#historyCarrier"),
        registros,
        "carrier",
        "Todos los carriers"
    );

    actualizarOpciones(
        $("#historyLocation"),
        registros,
        "ubicacion",
        "Todas las ubicaciones"
    );

    actualizarOpciones(
        $("#historyYard"),
        registros,
        "patio",
        "Todos los patios"
    );

    const numero = normalizarTexto($("#historyNumber").value);
    const carrier = $("#historyCarrier").value;
    const estado = $("#historyStatus").value;
    const ubicacion = $("#historyLocation").value;
    const patio = $("#historyYard").value;
    const fechaDesde = $("#historyDateFrom").value;
    const fechaHasta = $("#historyDateTo").value;

    const filtrados = registros.filter(registro => {
        const coincideNumero = normalizarTexto(registro.numero)
            .includes(numero);

        const coincideCarrier = !carrier ||
            registro.carrier === carrier;

        const coincideEstado = !estado ||
            registro.estado === estado;

        const coincideUbicacion = !ubicacion ||
            registro.ubicacion === ubicacion;

        const coincidePatio = !patio ||
            registro.patio === patio;

        const fechaRegistro = obtenerFechaISO(registro);

        const coincideDesde = !fechaDesde ||
            (fechaRegistro && fechaRegistro >= fechaDesde);

        const coincideHasta = !fechaHasta ||
            (fechaRegistro && fechaRegistro <= fechaHasta);

        return coincideNumero &&
            coincideCarrier &&
            coincideEstado &&
            coincideUbicacion &&
            coincidePatio &&
            coincideDesde &&
            coincideHasta;
    });

    // Calcular páginas
    const totalRegistros = filtrados.length;
    const totalPaginas = Math.ceil(
        totalRegistros / REGISTROS_POR_PAGINA
    );

    if (totalPaginas === 0) {
        paginaActual = 1;
    } else if (paginaActual > totalPaginas) {
        paginaActual = totalPaginas;
    }

    const inicio = (paginaActual - 1) * REGISTROS_POR_PAGINA;
    const fin = inicio + REGISTROS_POR_PAGINA;

    const registrosPagina = filtrados.slice(inicio, fin);

    // Mostrar únicamente los registros de la página actual
    $("#historyRecords").innerHTML = crearTabla(registrosPagina);

    // Crear el espacio de paginación si todavía no existe
    let paginacion = $("#historyPagination");

    if (!paginacion) {
        paginacion = document.createElement("div");
        paginacion.id = "historyPagination";
        paginacion.className = "history-pagination";

        $("#historyRecords").insertAdjacentElement(
            "afterend",
            paginacion
        );
    }

    // No mostrar controles si no se necesitan
    if (totalPaginas <= 1) {
        paginacion.innerHTML = "";
        paginacion.classList.add("hidden");
        return;
    }

    paginacion.classList.remove("hidden");

    const primerRegistro = inicio + 1;
    const ultimoRegistro = Math.min(fin, totalRegistros);

    paginacion.innerHTML = `
        <span class="history-pagination-info">
            Mostrando ${primerRegistro}–${ultimoRegistro}
            de ${totalRegistros} cajas
        </span>

        <div class="history-pagination-controls">
            <button
                type="button"
                class="history-page-button"
                data-history-page="${paginaActual - 1}"
                ${paginaActual === 1 ? "disabled" : ""}
                aria-label="Página anterior"
            >
                &#8592;
            </button>

            <span class="history-page-number">
                Página ${paginaActual} de ${totalPaginas}
            </span>

            <button
                type="button"
                class="history-page-button"
                data-history-page="${paginaActual + 1}"
                ${paginaActual === totalPaginas ? "disabled" : ""}
                aria-label="Página siguiente"
            >
                &#8594;
            </button>
        </div>
    `;
}

export async function renderizarRecientes(registrosExternos = null) {
    const registros = Array.isArray(registrosExternos)
        ? registrosExternos.slice(0, 5)
        : (registrosHistorial || []).slice(0, 5);
    const contenedor = $("#recentRecords");

    if (registros.length === 0) {
        contenedor.innerHTML =
            '<p class="empty-state">Todavía no hay registros.</p>';
        return;
    }

    const filas = registros.map(registro => `
        <tr>
            <td><strong>${escaparHTML(registro.numero)}</strong></td>
            <td>${escaparHTML(registro.carrier)}</td>
            <td>
                <span class="status-pill ${claseEstado(registro.estado)}">
                    ${escaparHTML(registro.estado)}
                </span>
            </td>
            <td>${escaparHTML(registro.ubicacion)}</td>
            <td>${escaparHTML(registro.spot || "Sin Spot")}</td>
            <td>${escaparHTML(registro.hora)}</td>
        </tr>
    `).join("");

    contenedor.innerHTML = `
        <table class="data-table">
            <thead>
                <tr>
                    <th>CAJA</th>
                    <th>CARRIER</th>
                    <th>STATUS</th>
                    <th>UBICACIÓN</th>
                    <th>SPOT</th>
                    <th>HORA</th>
                </tr>
            </thead>
            <tbody>${filas}</tbody>
        </table>
    `;
}

// ----------------------------------
// DETALLE DEL CONTENEDOR
// ----------------------------------

export async function mostrarDetalle(id) {
    // Buscar primero en los registros que ya están cargados en memoria.
    // Solo consultar al servidor si no encontramos la caja.
    const registro = registrosHistorial?.find(
        item => String(item.id) === String(id)
    ) || await buscarContenedor(id);

    const contenedor = $("#recordDetail");

    if (!registro) {
        window.alert("No se encontró el contenedor.");
        return;
    }

    contenedor.classList.remove("hidden");

    const campos = [
        ["Número", registro.numero],
        ["Carrier", registro.carrier],
        ["Status", registro.estado],
        ["Ubicación", registro.ubicacion],
        ["Número de Spot", registro.spot || "Sin Spot"],
        ["Patio", registro.patio],
        ["Operador", registro.operador],
        ["Fecha", registro.fecha],
        ["Hora", registro.hora],
        ["Observaciones", registro.observaciones || "Sin observaciones"]
    ];

    const contenido = campos.map(([titulo, valor]) => `
        <div class="confirmation-item">
            <small>${escaparHTML(titulo)}</small>
            <strong>${escaparHTML(valor)}</strong>
        </div>
    `).join("");

    const fotografias = registro.fotografias || [];

    const fotos = fotografias.map((foto, indice) => `
        <div class="detail-photo-item">
            <img
                src="${escaparHTML(foto.data)}"
                alt="Evidencia ${indice + 1} de ${escaparHTML(registro.numero)}"
            >
            <small>
                ${escaparHTML(foto.nombre || `Fotografía ${indice + 1}`)}
            </small>
        </div>
    `).join("");

    const fotoSello = registro.fotografiaSello
        ? `
            <div class="detail-photo-item">
                <img
                    src="${escaparHTML(registro.fotografiaSello.data)}"
                    alt="Fotografía del sello de ${escaparHTML(registro.numero)}"
                >
                <small>
                    ${escaparHTML(
                        registro.fotografiaSello.nombre ||
                        "Fotografía del sello"
                    )}
                </small>
            </div>
        `
        : '<p class="empty-state">No se registró fotografía del sello.</p>';

    contenedor.innerHTML = `
    <div class="detail-heading">
        <h3>Detalle de ${escaparHTML(registro.numero)}</h3>

        <button
            type="button"
            class="detail-toggle-button"
            data-close-detail
        >
            Cerrar ↑
        </button>
    </div>

        <div class="confirmation-grid">
            ${contenido}
        </div>

        <h4>
            Evidencias fotográficas (${fotografias.length})
        </h4>

        <div class="detail-photos">
            ${fotos || '<p class="empty-state">Sin fotografías generales.</p>'}
        </div>

        <h4>Fotografía del sello</h4>

        <div class="detail-photos">
            ${fotoSello}
        </div>
    `;


    contenedor.scrollIntoView({
        behavior: "smooth",
        block: "start"
    });
}


// ----------------------------------
// EDITAR REGISTRO - OPERADOR
// ----------------------------------

let edicionActual = null;


const CARRIERS_EDICION = [
    { value: "ALSA", label: "ALSA" },
    { value: "CHARGER", label: "CHARGER" },
    { value: "CONTENEDOR", label: "CONTENEDOR" },
    { value: "DX", label: "DX" },
    { value: "EXPRESS", label: "EXPRESS" },
    { value: "EXPRESS", label: "EXPEDITADO(XPON)" },
    { value: "FRUEHAUF", label: "FRUEHAUF" },
    { value: "FULTRARENT", label: "FULTRARENT" },
    { value: "GREAT WAY", label: "GREAT WAY" },
    { value: "HUNTER", label: "HUNTER" },
    { value: "JULSA", label: "JULSA" },
    { value: "LOGISTIC ONE", label: "LOGISTIC ONE" },
    { value: "LTD", label: "LTD" },
    { value: "MCKINNEY", label: "MCKINNEY" },
    { value: "METROTRAILER", label: "METROTRAILER" },
    { value: "MILLENIAL", label: "MILLENIAL" },
    { value: "N/D", label: "N/D" },
    { value: "POINT", label: "POINT" },
    { value: "RT", label: "RT" },
    { value: "SARMW", label: "SARMW" },
    { value: "SCHNEIDER", label: "SCHNEIDER" },
    { value: "SER", label: "SER" },
    { value: "STAR", label: "STAR" },
    { value: "SUPERTRACK", label: "SUPERTRACK" },
    { value: "TB", label: "TB" },
    { value: "TEN", label: "TEN" },
    { value: "TRAYECTO", label: "TRAYECTO" },
    { value: "TSM", label: "TSM" },
    { value: "TWO WAY", label: "TWO WAY" },
    { value: "VOYAGER", label: "VOYAGER" },
    { value: "WHEELKING", label: "WHEELKING" }
];

const UBICACIONES_EDICION = {
    "T-REX": ["Zona A", "Zona B", "Zona C", "Zona D"],
    "FÓSIL": ["Fila 1", "Fila 2", "Fila 3", "Fila 4"]
};

function requiereSelloEdicion(estado) {
    return [
        "Cargado Prod",
        "Equipo vacío",
        "Dañado"
    ].includes(estado);
}

function renderizarFotosEdicion() {
    const contenedor = $("#recordDetail");

    if (!edicionActual || !contenedor) return;

    const generales = [
        ...edicionActual.fotografias.map((foto, indice) => ({
            ...foto,
            origen: "existente",
            indice
        })),
        ...edicionActual.nuevasFotografias.map((foto, indice) => ({
            ...foto,
            origen: "nueva",
            indice
        }))
    ];

    const htmlGenerales = generales.map(foto => `
        <div class="detail-photo-item">
            <img src="${escaparHTML(foto.data)}"
                 alt="Fotografía general">
            <small>${escaparHTML(foto.nombre || "Fotografía")}</small>
            <button type="button"
                    class="table-action"
                    data-remove-general="${foto.origen}:${foto.indice}">
                Quitar
            </button>
        </div>
    `).join("");

    const sello = edicionActual.nuevoSello || edicionActual.sello;

    const htmlSello = sello
        ? `
            <div class="detail-photo-item">
                <img src="${escaparHTML(sello.data)}"
                     alt="Fotografía del sello">
                <small>${escaparHTML(sello.nombre || "Fotografía del sello")}</small>
                <button type="button"
                        class="table-action"
                        data-remove-seal>
                    Quitar sello
                </button>
            </div>
        `
        : '<p class="empty-state">No hay fotografía del sello.</p>';

    const zonaGenerales = contenedor.querySelector("#editGeneralPhotos");
    const zonaSello = contenedor.querySelector("#editSealPhoto");
    const contador = contenedor.querySelector("#editPhotoCounter");

    if (zonaGenerales) {
        zonaGenerales.innerHTML = htmlGenerales ||
            '<p class="empty-state">Agrega al menos una fotografía.</p>';
    }

    if (zonaSello) {
        zonaSello.innerHTML = htmlSello;
    }

    if (contador) {
        contador.textContent = `${generales.length} / 5 fotografías`;
    }
}

async function mostrarEditor(id) {
    const registro = registrosHistorial?.find(
        item => String(item.id) === String(id)
    ) || await buscarContenedor(id);

    if (!registro) {
        window.alert("No se encontró el contenedor.");
        return;
    }

    edicionActual = {
        id: registro.id,
        registro,
        fotografias: [...(registro.fotografias || [])],
        nuevasFotografias: [],
        sello: registro.fotografiaSello || null,
        nuevoSello: null
    };

    const detalle = $("#recordDetail");
    const ubicaciones = UBICACIONES_EDICION[registro.patio] || [];

    const opcionesCarrier = CARRIERS_EDICION.map(carrier => `
    <option value="${escaparHTML(carrier.value)}"
        ${registro.carrier === carrier.value && carrier.label === "EXPRESS" ? "selected" : ""}>
        ${escaparHTML(carrier.label)}
    </option>
`).join("");

    const opcionesUbicacion = ubicaciones.map(ubicacion => `
        <option value="${escaparHTML(ubicacion)}"
            ${registro.ubicacion === ubicacion ? "selected" : ""}>
            ${escaparHTML(ubicacion)}
        </option>
    `).join("");

    detalle.classList.remove("hidden");

    detalle.innerHTML = `
        <div class="detail-heading">
            <h3>Editar contenedor ${escaparHTML(registro.numero)}</h3>
            <button type="button"
                    class="detail-toggle-button"
                    data-close-detail>
                Cerrar
            </button>
        </div>

        <form id="editContainerForm">
            <div class="form-grid">

                <div class="form-group full-width">
                    <label>Número de contenedor</label>
                    <input type="text"
                           value="${escaparHTML(registro.numero)}"
                           disabled>
                    <small>El número de contenedor no se puede modificar.</small>
                </div>

                <div class="form-group">
                    <label for="editCarrier">Carrier *</label>
                    <select id="editCarrier" required>
                        <option value="">Selecciona un carrier</option>
                        ${opcionesCarrier}
                    </select>
                </div>

                <div class="form-group">
                    <label for="editStatus">Status *</label>
                    <select id="editStatus" required>
                        <option value="Vacío" ${registro.estado === "Vacío" ? "selected" : ""}>Vacío</option>
                        <option value="Cargado Prod" ${registro.estado === "Cargado Prod" ? "selected" : ""}>Cargado Prod</option>
                        <option value="Equipo vacío" ${registro.estado === "Equipo vacío" ? "selected" : ""}>Equipo vacío</option>
                        <option value="Dañado" ${registro.estado === "Dañado" ? "selected" : ""}>Con alguna Discrepancia</option>
                    </select>
                </div>

                <div class="form-group">
                    <label for="editYard">Patio *</label>
                    <select id="editYard" required>
                        <option value="T-REX" ${registro.patio === "T-REX" ? "selected" : ""}>T-REX</option>
                        <option value="FÓSIL" ${registro.patio === "FÓSIL" ? "selected" : ""}>FÓSIL</option>
                    </select>
                </div>

                <div class="form-group">
                    <label for="editLocation">Ubicación *</label>
                    <select id="editLocation" required>
                        ${opcionesUbicacion}
                    </select>
                </div>

                <div class="form-group">
                    <label for="editSpot">Número de Spot *</label>
                    <input id="editSpot"
                           type="number"
                           min="1"
                           step="1"
                           value="${escaparHTML(registro.spot ?? "")}"
                           required>
                </div>

                <div class="form-group full-width">
                    <label for="editObservations">Observaciones</label>
                    <textarea id="editObservations"
                              rows="3">${escaparHTML(registro.observaciones || "")}</textarea>
                </div>

                <div class="form-group full-width">
                    <h4>Fotografías generales</h4>
                    <p id="editPhotoCounter"></p>
                    <div id="editGeneralPhotos" class="detail-photos"></div>
                    <label for="editGeneralFiles">Agregar fotografías</label>
                    <input id="editGeneralFiles"
                           type="file"
                           accept="image/jpeg,image/png,image/webp"
                           multiple>
                </div>

                <div class="form-group full-width">
                    <h4>Fotografía del sello</h4>
                    <div id="editSealPhoto" class="detail-photos"></div>
                    <label for="editSealFile">Agregar o reemplazar fotografía del sello</label>
                    <input id="editSealFile"
                           type="file"
                           accept="image/jpeg,image/png,image/webp">
                    <small>Obligatoria para Cargado Prod, Equipo vacío y Dañado.</small>
                </div>

                <div class="form-group full-width">
                    <small>
                        Registro original: ${escaparHTML(registro.operador || "Sin operador")}
                        · ${escaparHTML(registro.fecha || "")}
                        · ${escaparHTML(registro.hora || "")}
                    </small>
                </div>
            </div>

            <div class="wizard-footer">
                <button type="button"
                        class="btn btn-secondary"
                        data-cancel-edit>
                    Cancelar
                </button>
                <button type="submit"
                        class="btn btn-primary"
                        id="saveContainerEdit">
                    Guardar cambios
                </button>
            </div>

            <div id="editMessage" class="message hidden"></div>
        </form>
    `;

    renderizarFotosEdicion();

    detalle.scrollIntoView({
        behavior: "smooth",
        block: "start"
    });
}


async function guardarEdicion(event) {
    event.preventDefault();

    if (!edicionActual) return;

    const boton = $("#saveContainerEdit");
    const mensaje = $("#editMessage");

    const carrier = $("#editCarrier").value.trim();
    const estado = $("#editStatus").value;
    const patio = $("#editYard").value;
    const ubicacion = $("#editLocation").value;
    const spotTexto = $("#editSpot").value.trim();
    const observaciones = $("#editObservations").value.trim();

    // Validar campos obligatorios.
    if (!carrier || !estado || !patio || !ubicacion || !spotTexto) {
        mensaje.textContent = "Completa todos los campos obligatorios.";
        mensaje.classList.remove("hidden");
        return;
    }

    // Validar Status.
    const estadosPermitidos = [
        "Vacío",
        "Cargado Prod",
        "Equipo vacío",
        "Dañado"
    ];

    if (!estadosPermitidos.includes(estado)) {
        mensaje.textContent = "El Status seleccionado no es válido.";
        mensaje.classList.remove("hidden");
        return;
    }

    // Validar Patio y Ubicación.
    const ubicacionesPermitidas = UBICACIONES_EDICION[patio] || [];

    if (!ubicacionesPermitidas.includes(ubicacion)) {
        mensaje.textContent = "La ubicación no corresponde al patio seleccionado.";
        mensaje.classList.remove("hidden");
        return;
    }

    // Validar Spot como número entero positivo.
    const spot = Number(spotTexto);

    if (!Number.isInteger(spot) || spot <= 0) {
        mensaje.textContent = "El Spot debe ser un número entero mayor que cero.";
        mensaje.classList.remove("hidden");
        return;
    }

    // Preparar fotografías generales.
    const fotografias = [
        ...edicionActual.fotografias,
        ...edicionActual.nuevasFotografias
    ];

    if (fotografias.length < 1 || fotografias.length > 5) {
        mensaje.textContent = "Debes conservar entre 1 y 5 fotografías generales.";
        mensaje.classList.remove("hidden");
        return;
    }

    // Conservar el sello existente o utilizar el nuevo.
    const sello = edicionActual.nuevoSello || edicionActual.sello;

    if (requiereSelloEdicion(estado) && !sello) {
        mensaje.textContent =
            "El Status seleccionado requiere una fotografía del sello.";
        mensaje.classList.remove("hidden");
        return;
    }

    const datos = {
        carrier,
        estado,
        patio,
        ubicacion,
        spot,
        observaciones,
        fotografias,
        fotografiaSello: sello,
        perfilActor: "Operador",
        actorNombre: "Operador"
    };

    try {
        boton.disabled = true;
        boton.textContent = "Guardando...";
        mensaje.classList.add("hidden");
        mensaje.textContent = "";

        const id = edicionActual.id;
        // Guardar y recibir el registro actualizado desde el servidor.
        const registroActualizado = await editarContenedor(id, datos);
        // Actualizar el registro en memoria, sin volver a descargar los 933 registros.
            if (registroActualizado && Array.isArray(registrosHistorial)) {
            const indice = registrosHistorial.findIndex(
                registro => String(registro.id) === String(id)
            );
           if (indice >= 0) {
            registrosHistorial[indice] = registroActualizado;
        } else {
            registrosHistorial.push(registroActualizado);
            }
        }
            // Cerrar el editor y actualizar la pantalla usando los datos en memoria.
            edicionActual = null;

        await renderizarHistorial(false);
        await renderizarRecientes();
        await mostrarDetalle(id);

        window.alert("Los cambios del contenedor se guardaron correctamente.");

    } catch (error) {
        console.error("Error al guardar edición:", error);

        mensaje.textContent =
            error.message || "No fue posible guardar los cambios.";

        mensaje.classList.remove("hidden");

        boton.disabled = false;
        boton.textContent = "Guardar cambios";
    }
}

// ----------------------------------
// ELIMINAR REGISTRO
// ----------------------------------

async function eliminarRegistroOperador(id) {
    const registro = await buscarContenedor(id);

    if (!registro) {
        window.alert("No se encontró el contenedor.");
        return;
    }

    const confirmar = window.confirm(
        `¿Estás seguro de eliminar la caja ${registro.numero}?\n\n` +
        "Esta acción no se puede deshacer."
    );

    if (!confirmar) return;

    await eliminarContenedor(id);

    await renderizarHistorial();
    await renderizarRecientes();

    const detalle = $("#recordDetail");

    if (detalle) {
        detalle.classList.add("hidden");
        detalle.innerHTML = "";
    }

    window.alert(
        `La caja ${registro.numero} fue eliminada correctamente.`
    );
}

// ----------------------------------
// INICIALIZAR HISTORIAL
// ----------------------------------

export function inicializarHistorial() {
    $("#applyHistoryFilters").addEventListener("click", () => {
    paginaActual = 1;

   renderizarHistorial(false).catch(error => {
    console.error("Error al filtrar registros:", error);
    });
    });

    $("#clearHistoryFilters").addEventListener("click", () => {
    $("#historyNumber").value = "";
    $("#historyCarrier").value = "";
    $("#historyStatus").value = "";
    $("#historyLocation").value = "";
    $("#historyYard").value = "";
    $("#historyDateFrom").value = "";
    $("#historyDateTo").value = "";

    paginaActual = 1;

    renderizarHistorial(false).catch(error => {
    console.error("Error al limpiar filtros:", error);
    });
    });

    $("#historialView").addEventListener("click", event => {
    const botonPagina = event.target.closest("[data-history-page]");

    if (!botonPagina || botonPagina.disabled) return;

    paginaActual = Number(botonPagina.dataset.historyPage);

    renderizarHistorial(false).catch(error => {
        console.error("Error al cambiar de página:", error);
    });
    });


$("#historyRecords").addEventListener("click", event => {
    const botonDetalle = event.target.closest("[data-detail]");

    if (botonDetalle) {
        mostrarDetalle(botonDetalle.dataset.detail).catch(error => {
            console.error("Error al consultar contenedor:", error);
            window.alert(error.message);
        });
        return;
    }

    const botonEditar = event.target.closest("[data-edit]");

    if (botonEditar) {
        mostrarEditor(botonEditar.dataset.edit).catch(error => {
            console.error("Error al abrir editor:", error);
            window.alert(error.message);
        });
        return;
    }

    const botonEliminar = event.target.closest("[data-delete]");

    if (botonEliminar) {
        eliminarRegistroOperador(
            botonEliminar.dataset.delete
        ).catch(error => {
            console.error("Error al eliminar contenedor:", error);
            window.alert(error.message);
        });
    }
});

const panelDetalle = $("#recordDetail");

panelDetalle.addEventListener("click", event => {
    const botonCerrar = event.target.closest("[data-close-detail]");
    const botonCancelar = event.target.closest("[data-cancel-edit]");
    const botonQuitarFoto = event.target.closest("[data-remove-general]");
    const botonQuitarSello = event.target.closest("[data-remove-seal]");

    if (botonCerrar || botonCancelar) {
        edicionActual = null;
        panelDetalle.classList.add("hidden");
        panelDetalle.innerHTML = "";
        return;
    }

    if (botonQuitarFoto && edicionActual) {
        const [origen, indiceTexto] = botonQuitarFoto.dataset.removeGeneral.split(":");
        const indice = Number(indiceTexto);

        if (origen === "existente") {
            edicionActual.fotografias.splice(indice, 1);
        } else if (origen === "nueva") {
            edicionActual.nuevasFotografias.splice(indice, 1);
        }

        renderizarFotosEdicion();
        return;
    }

    if (botonQuitarSello && edicionActual) {
        edicionActual.sello = null;
        edicionActual.nuevoSello = null;
        renderizarFotosEdicion();
    }
});

panelDetalle.addEventListener("change", async event => {
    if (!edicionActual) return;

    if (event.target.id === "editYard") {
        const patio = event.target.value;
        const ubicacion = $("#editLocation");
        const opciones = UBICACIONES_EDICION[patio] || [];

        ubicacion.innerHTML = `
            <option value="">Selecciona una ubicación</option>
            ${opciones.map(nombre => `
                <option value="${escaparHTML(nombre)}">
                    ${escaparHTML(nombre)}
                </option>
            `).join("")}
        `;
        return;
    }

    if (event.target.id === "editGeneralFiles") {
        const archivos = event.target.files;

        if (!archivos.length) return;

        try {
            const actuales = edicionActual.fotografias.length +
                edicionActual.nuevasFotografias.length;

            const nuevas = await prepararFotografias(archivos, actuales);

            edicionActual.nuevasFotografias.push(...nuevas);
            renderizarFotosEdicion();

        } catch (error) {
            window.alert(error.message);
        }

        event.target.value = "";
        return;
    }

    if (event.target.id === "editSealFile") {
        const archivo = event.target.files[0];

        if (!archivo) return;

        try {
            const [foto] = await prepararFotografias([archivo], 0);
            edicionActual.nuevoSello = foto;
            renderizarFotosEdicion();

        } catch (error) {
            window.alert(error.message);
        }

        event.target.value = "";
    }
});

panelDetalle.addEventListener("submit", event => {
    if (event.target.id !== "editContainerForm") return;

    guardarEdicion(event).catch(error => {
        console.error("Error al guardar edición:", error);
        window.alert(error.message);
    });
});

}