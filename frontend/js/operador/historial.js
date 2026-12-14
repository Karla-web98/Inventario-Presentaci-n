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

// ICONOS (SVG en línea, heredan el color del botón)
const ICONO_VER =
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const ICONO_EDITAR =
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>';
const ICONO_ELIMINAR =
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="m19 6-1 14H6L5 6"/><path d="M10 11v5M14 11v5"/></svg>';

function crearPill(estado) {
    return `
        <span class="status-pill ${claseEstado(estado)}">
            ${escaparHTML(estado)}
        </span>
    `;
}

// TABLA DEL HISTORIAL
// Columnas: CAJA, CARRIER, STATUS, PATIO, UBICACIÓN, SPOT, ACCIONES
function crearTabla(registros) {
    if (registros.length === 0) {
        return '<p class="empty-state">No se encontraron registros.</p>';
    }

    const filas = registros.map(registro => `
        <tr>
            <td>${escaparHTML(registro.numero)}</td>
            <td>${escaparHTML(registro.carrier)}</td>
            <td>${crearPill(registro.estado)}</td>
            <td>${escaparHTML(registro.patio)}</td>
            <td>${escaparHTML(registro.ubicacion)}</td>
            <td><strong>${escaparHTML(registro.spot || "Sin Spot")}</strong></td>
            <td>
                <div class="inventory-actions">
                    <button
                        type="button"
                        class="table-action icon-btn"
                        data-detail="${escaparHTML(registro.id)}"
                        aria-label="Consultar ${escaparHTML(registro.numero)}"
                        title="Consultar"
                    >${ICONO_VER}</button>
                    <button
                        type="button"
                        class="table-action icon-btn"
                        data-edit="${escaparHTML(registro.id)}"
                        aria-label="Editar ${escaparHTML(registro.numero)}"
                        title="Editar"
                    >${ICONO_EDITAR}</button>
                    <button
                        type="button"
                        class="table-action icon-btn"
                        data-delete="${escaparHTML(registro.id)}"
                        aria-label="Eliminar ${escaparHTML(registro.numero)}"
                        title="Eliminar"
                    >${ICONO_ELIMINAR}</button>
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
                    <th>PATIO</th>
                    <th>UBICACIÓN</th>
                    <th>SPOT</th>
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

    // Filtros: Número de caja, Status y Spot
    const numero = normalizarTexto($("#historyNumber").value);
    const estado = $("#historyStatus").value;
    const spotTexto = $("#historySpot").value.trim();
    const spotBuscado = spotTexto === "" ? null : Number(spotTexto);

    const filtrados = registros.filter(registro => {
        const coincideNumero = normalizarTexto(registro.numero)
            .includes(numero);

        const coincideEstado = !estado ||
            registro.estado === estado;

        const coincideSpot = spotBuscado === null ||
            Number(registro.spot) === spotBuscado;

        return coincideNumero && coincideEstado && coincideSpot;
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

    if (totalRegistros === 0) {
        paginacion.innerHTML = "";
        paginacion.classList.add("hidden");
        return;
    }

    paginacion.classList.remove("hidden");

    const primerRegistro = inicio + 1;
    const ultimoRegistro = Math.min(fin, totalRegistros);

    // Los botones de página solo aparecen si hay más de una página
    const controles = totalPaginas > 1 ? `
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
    ` : "";

    paginacion.innerHTML = `
        <span class="history-pagination-info">
            Mostrando ${primerRegistro}–${ultimoRegistro}
            de ${totalRegistros} cajas
        </span>
        ${controles}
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
            <td>${escaparHTML(registro.numero)}</td>
            <td>${escaparHTML(registro.carrier)}</td>
            <td>${crearPill(registro.estado)}</td>
            <td>${escaparHTML(registro.ubicacion)}</td>
            <td><strong>${escaparHTML(registro.spot || "Sin Spot")}</strong></td>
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
// DETALLE DEL CONTENEDOR (se abre como ventana emergente por CSS)
// ----------------------------------

function dato(titulo, valor) {
    return `
        <div class="detail-fact">
            <small>${escaparHTML(titulo)}</small>
            <strong>${escaparHTML(valor)}</strong>
        </div>
    `;
}

function crearFoto(foto, alt, nombreRespaldo) {
    return `
        <div class="detail-photo-item">
            <img src="${escaparHTML(foto.data)}" alt="${escaparHTML(alt)}">
            <div class="detail-photo-caption">
                <small>${escaparHTML(foto.nombre || nombreRespaldo)}</small>
                <button type="button" class="table-action" data-zoom>
                    Ampliar
                </button>
            </div>
        </div>
    `;
}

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

    const fotografias = registro.fotografias || [];

    const fotos = fotografias.map((foto, indice) =>
        crearFoto(
            foto,
            `Evidencia ${indice + 1} de ${registro.numero}`,
            `Fotografía ${indice + 1}`
        )
    ).join("");

    const fotoSello = registro.fotografiaSello
        ? crearFoto(
            registro.fotografiaSello,
            `Fotografía del sello de ${registro.numero}`,
            "Fotografía del sello"
        )
        : '<p class="empty-state">No se registró fotografía del sello.</p>';

    contenedor.innerHTML = `
        <div class="detail-modal-box" role="dialog" aria-modal="true" aria-labelledby="detailTitle">
            <header class="modal-head">
                <div class="modal-head-main">
                    <span class="mode-badge mode-view">Consulta</span>
                    <div>
                        <small class="detail-kicker">Caja</small>
                        <h3 id="detailTitle" class="detail-number">${escaparHTML(registro.numero)}</h3>
                    </div>
                    ${crearPill(registro.estado)}
                </div>
                <button type="button" class="back-btn" data-close-detail>← Volver al historial</button>
            </header>

            <div class="modal-body">
                <div class="detail-columns">
                    <section class="detail-block">
                        <h4>Ubicación en patio</h4>
                        <div class="detail-facts">
                            ${dato("Carrier", registro.carrier)}
                            ${dato("Patio", registro.patio)}
                            ${dato("Ubicación", registro.ubicacion)}
                            ${dato("Spot", registro.spot || "Sin Spot")}
                        </div>

                        <h4>Registro</h4>
                        <div class="detail-facts detail-facts-small">
                            ${dato("Operador", registro.operador)}
                            ${dato("Fecha y hora", `${registro.fecha || ""} ${registro.hora || ""}`.trim())}
                        </div>

                        <div class="confirmation-item">
                            <small>Observaciones</small>
                            <strong>${escaparHTML(registro.observaciones || "Sin observaciones")}</strong>
                        </div>
                    </section>

                    <section class="detail-block">
                        <h4>Evidencias fotográficas (${fotografias.length})</h4>
                        <div class="detail-photos">
                            ${fotos || '<p class="empty-state">Sin fotografías generales.</p>'}
                        </div>

                        <h4>Fotografía del sello</h4>
                        <div class="detail-photos">
                            ${fotoSello}
                        </div>
                    </section>
                </div>
            </div>

            <footer class="modal-foot">
                <span class="modal-foot-hint">Estás en modo consulta: no se puede modificar nada aquí.</span>
                <button type="button" class="btn btn-secondary" data-close-detail>Cerrar</button>
                <button type="button" class="btn btn-primary" data-edit="${escaparHTML(registro.id)}">
                    ${ICONO_EDITAR} Editar registro
                </button>
            </footer>
        </div>
    `;

    contenedor.querySelector(".modal-body").scrollTop = 0;
}

// ----------------------------------
// AMPLIAR FOTOGRAFÍA
// ----------------------------------

function ampliarFoto(src, alt) {
    const capa = document.createElement("div");
    capa.className = "lightbox";
    capa.setAttribute("role", "dialog");
    capa.setAttribute("aria-modal", "true");
    capa.setAttribute("aria-label", alt || "Fotografía");

    const imagen = document.createElement("img");
    imagen.src = src;
    imagen.alt = alt || "";

    const cerrar = document.createElement("button");
    cerrar.type = "button";
    cerrar.className = "btn btn-secondary lightbox-close";
    cerrar.textContent = "Cerrar";

    capa.append(imagen, cerrar);
    capa.addEventListener("click", () => capa.remove());

    document.body.appendChild(capa);
    cerrar.focus();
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
                    class="table-action danger"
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
                        class="table-action danger"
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

async function mostrarEditor(id, origen = "tabla") {
    const registro = registrosHistorial?.find(
        item => String(item.id) === String(id)
    ) || await buscarContenedor(id);

    if (!registro) {
        window.alert("No se encontró el contenedor.");
        return;
    }

    edicionActual = {
        id: registro.id,
        origen,
        registro,
        fotografias: [...(registro.fotografias || [])],
        nuevasFotografias: [],
        sello: registro.fotografiaSello || null,
        nuevoSello: null
    };

    const detalle = $("#recordDetail");
    const ubicaciones = UBICACIONES_EDICION[registro.patio] || [];

    // CORRECCIÓN: antes solo se marcaba "selected" si la etiqueta era "EXPRESS",
    // así que al editar cualquier otro carrier el select quedaba vacío.
    // Ahora se marca la primera opción cuyo valor coincide con el del registro.
    let carrierMarcado = false;

    const opcionesCarrier = CARRIERS_EDICION.map(carrier => {
        const marcar = !carrierMarcado && registro.carrier === carrier.value;
        if (marcar) carrierMarcado = true;

        return `
            <option value="${escaparHTML(carrier.value)}"
                ${marcar ? "selected" : ""}>
                ${escaparHTML(carrier.label)}
            </option>
        `;
    }).join("");

    const opcionesUbicacion = ubicaciones.map(ubicacion => `
        <option value="${escaparHTML(ubicacion)}"
            ${registro.ubicacion === ubicacion ? "selected" : ""}>
            ${escaparHTML(ubicacion)}
        </option>
    `).join("");

    detalle.classList.remove("hidden");

    detalle.innerHTML = `
        <form id="editContainerForm" class="detail-modal-box mode-edit" role="dialog" aria-modal="true" aria-labelledby="detailTitle">
            <header class="modal-head">
                <div class="modal-head-main">
                    <span class="mode-badge mode-edit-badge">Editando</span>
                    <div>
                        <small class="detail-kicker">Caja</small>
                        <h3 id="detailTitle" class="detail-number">${escaparHTML(registro.numero)}</h3>
                    </div>
                    ${crearPill(registro.estado)}
                </div>
                <button type="button" class="back-btn" data-cancel-edit>← Volver sin guardar</button>
            </header>

            <div class="modal-body">
                <p class="edit-notice">
                    <strong>Modo edición.</strong>
                    Los cambios no se guardan hasta que presiones «Guardar cambios».
                </p>

                <section class="edit-section">
                    <h4>Datos del contenedor</h4>
                    <div class="form-grid">
                        <div class="form-group full-width">
                            <label>Número de contenedor</label>
                            <input type="text"
                                   value="${escaparHTML(registro.numero)}"
                                   disabled>
                            <small>El número de contenedor no se puede modificar.</small>
                        </div>

                        <div class="form-group">
                            <label for="editCarrier">Carrier</label>
                            <select id="editCarrier">
                                <option value="">Conservar Carrier actual</option>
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
                    </div>
                </section>

                <section class="edit-section">
                    <h4>Ubicación en patio</h4>
                    <div class="form-grid">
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
                    </div>
                </section>

                <section class="edit-section">
                    <h4>Observaciones</h4>
                    <div class="form-group">
                        <label for="editObservations" class="sr-only">Observaciones</label>
                        <textarea id="editObservations"
                                  rows="3"
                                  placeholder="Escribe aquí si hay algo que reportar">${escaparHTML(registro.observaciones || "")}</textarea>
                    </div>
                </section>

                <section class="edit-section">
                    <h4>Fotografías</h4>

                    <div class="edit-photos-head">
                        <strong>Evidencias generales</strong>
                        <span id="editPhotoCounter"></span>
                    </div>
                    <div id="editGeneralPhotos" class="detail-photos"></div>
                    <label class="btn btn-secondary file-btn" for="editGeneralFiles">＋ Agregar fotografías</label>
                    <input id="editGeneralFiles"
                           type="file"
                           accept="image/jpeg,image/png,image/webp"
                           multiple
                           hidden>

                    <div class="edit-photos-head edit-photos-sello">
                        <strong>Fotografía del sello</strong>
                        <span>Obligatoria para Cargado Prod, Equipo vacío y Dañado.</span>
                    </div>
                    <div id="editSealPhoto" class="detail-photos"></div>
                    <label class="btn btn-secondary file-btn" for="editSealFile">＋ Agregar o reemplazar sello</label>
                    <input id="editSealFile"
                           type="file"
                           accept="image/jpeg,image/png,image/webp"
                           hidden>
                </section>

                <p class="edit-original">
                    Registro original: ${escaparHTML(registro.operador || "Sin operador")}
                    · ${escaparHTML(registro.fecha || "")}
                    · ${escaparHTML(registro.hora || "")}
                </p>
            </div>

            <footer class="modal-foot">
                <div id="editMessage" class="message hidden"></div>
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
            </footer>
        </form>
    `;

    renderizarFotosEdicion();

    detalle.querySelector(".modal-body").scrollTop = 0;
}


async function guardarEdicion(event) {
    event.preventDefault();

    if (!edicionActual) return;

    const boton = $("#saveContainerEdit");
    const mensaje = $("#editMessage");

    const carrierSeleccionado = $("#editCarrier").value.trim();
    const carrier = carrierSeleccionado || edicionActual.registro.carrier;
    const estado = $("#editStatus").value;
    const patio = $("#editYard").value;
    const ubicacion = $("#editLocation").value;
    const spotTexto = $("#editSpot").value.trim();
    const observaciones = $("#editObservations").value.trim();

    // Validar campos obligatorios.
    if (!estado || !patio || !ubicacion || !spotTexto) {
        mensaje.textContent = "Completa todos los campos obligatorios.";
        mensaje.className = "message error";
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
        mensaje.className = "message error";
        return;
    }

    // Validar Patio y Ubicación.
    const ubicacionesPermitidas = UBICACIONES_EDICION[patio] || [];

    if (!ubicacionesPermitidas.includes(ubicacion)) {
        mensaje.textContent = "La ubicación no corresponde al patio seleccionado.";
        mensaje.className = "message error";
        return;
    }

    // Validar Spot como número entero positivo.
    const spot = Number(spotTexto);

    if (!Number.isInteger(spot) || spot <= 0) {
        mensaje.textContent = "El Spot debe ser un número entero mayor que cero.";
        mensaje.className = "message error";
        return;
    }

    // Preparar fotografías generales.
    const fotografias = [
        ...edicionActual.fotografias,
        ...edicionActual.nuevasFotografias
    ];

    if (fotografias.length < 1 || fotografias.length > 5) {
        mensaje.textContent = "Debes conservar entre 1 y 5 fotografías generales.";
        mensaje.className = "message error";
        return;
    }

    // Conservar el sello existente o utilizar el nuevo.
    const sello = edicionActual.nuevoSello || edicionActual.sello;

    if (requiereSelloEdicion(estado) && !sello) {
        mensaje.textContent =
            "El Status seleccionado requiere una fotografía del sello.";
        mensaje.className = "message error";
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
        mensaje.className = "message hidden";
        mensaje.textContent = "";

        const id = edicionActual.id;
        // Guardar y recibir el registro actualizado desde el servidor.
        const registroActualizado = await editarContenedor(id, datos);
        // Actualizar el registro en memoria, sin volver a descargar todos los registros.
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
        mensaje.className = "message error";

        boton.disabled = false;
        boton.textContent = "Guardar cambios";
    }
}

// ----------------------------------
// INICIALIZAR HISTORIAL
// ----------------------------------

export function inicializarHistorial() {
    function buscar() {
        paginaActual = 1;

        renderizarHistorial(false).catch(error => {
            console.error("Error al filtrar registros:", error);
        });
    }

    // Botón "Busca", tecla Enter en los campos y cambio de Status
    $("#applyHistoryFilters").addEventListener("click", buscar);
    $("#historyStatus").addEventListener("change", buscar);

    ["#historyNumber", "#historySpot"].forEach(selector => {
        $(selector).addEventListener("keydown", event => {
            if (event.key === "Enter") {
                event.preventDefault();
                buscar();
            }
        });
    });

    // Botón "Borrar"
    $("#clearHistoryFilters").addEventListener("click", () => {
        $("#historyNumber").value = "";
        $("#historyStatus").value = "";
        $("#historySpot").value = "";

        buscar();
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
    const botonEliminar = event.target.closest("[data-delete]");

    if (botonEliminar) {
        const id = botonEliminar.dataset.delete;

        const registro = registrosHistorial?.find(
            item => String(item.id) === String(id)
        );

        if (!registro) {
            window.alert("No se encontró el contenedor seleccionado.");
            return;
        }

        const confirmar = window.confirm(
            `¿Eliminar definitivamente el contenedor ${registro.numero} ` +
            `(Carrier: ${registro.carrier})?\n\n` +
            "Esta acción no se puede deshacer."
        );

        if (!confirmar) return;

        botonEliminar.disabled = true;

        eliminarContenedor(id, "Operador", "Operador")
            .then(async resultado => {
                await renderizarHistorial(true);

                window.alert(
                    resultado.mensaje ||
                    "Contenedor eliminado correctamente."
                );
            })
            .catch(error => {
                console.error("Error al eliminar contenedor:", error);
                window.alert(error.message);
                botonEliminar.disabled = false;
            });

        return;
    }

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
});

    const panelDetalle = $("#recordDetail");

    function cerrarPanel() {
        edicionActual = null;
        panelDetalle.classList.add("hidden");
        panelDetalle.innerHTML = "";
    }

    // Cancelar la edición: si se abrió desde la consulta, regresa a ella
    function cancelarEdicion() {
        const id = edicionActual?.id;
        const volver = edicionActual?.origen === "detalle";

        edicionActual = null;

        if (volver && id !== undefined) {
            mostrarDetalle(id).catch(error => {
                console.error("Error al volver a la consulta:", error);
                cerrarPanel();
            });
        } else {
            cerrarPanel();
        }
    }

    // Escape cierra primero la foto ampliada y luego el panel
    document.addEventListener("keydown", event => {
        if (event.key !== "Escape") return;

        const capa = document.querySelector(".lightbox");

        if (capa) {
            capa.remove();
            return;
        }

        if (panelDetalle.classList.contains("hidden")) return;

        if (edicionActual) {
            cancelarEdicion();
        } else {
            cerrarPanel();
        }
    });

    panelDetalle.addEventListener("click", event => {
        const botonCerrar = event.target.closest("[data-close-detail]");
        const botonCancelar = event.target.closest("[data-cancel-edit]");
        const botonQuitarFoto = event.target.closest("[data-remove-general]");
        const botonQuitarSello = event.target.closest("[data-remove-seal]");
        const botonEditar = event.target.closest("[data-edit]");
        const botonAmpliar = event.target.closest("[data-zoom]");
        const imagenDetalle = !edicionActual &&
            event.target.closest(".detail-photo-item img");

        // Clic en el fondo oscuro: cierra la consulta (no la edición,
        // para no perder cambios por accidente)
        if (event.target === panelDetalle) {
            if (!edicionActual) cerrarPanel();
            return;
        }

        if (botonCancelar) {
            cancelarEdicion();
            return;
        }

        if (botonCerrar) {
            cerrarPanel();
            return;
        }

        // "Editar" dentro de la consulta
        if (botonEditar) {
            mostrarEditor(botonEditar.dataset.edit, "detalle").catch(error => {
                console.error("Error al abrir editor:", error);
                window.alert(error.message);
            });
            return;
        }

        // Ampliar fotografía (botón o clic sobre la imagen)
        if (botonAmpliar || imagenDetalle) {
            const imagen = imagenDetalle ||
                botonAmpliar
                    .closest(".detail-photo-item")
                    ?.querySelector("img");

            if (imagen) ampliarFoto(imagen.src, imagen.alt);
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