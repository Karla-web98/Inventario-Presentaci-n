"use strict";

const $ = selector => document.querySelector(selector);

let spots = [];
let patioActivo = "";

export async function cargarCatalogoSpots() {
    const respuesta = await fetch("/api/spots");
    const datos = await respuesta.json();

    if (!respuesta.ok || !datos.ok) {
        throw new Error("No fue posible cargar los Spots.");
    }

    spots = datos.registros || [];
    return spots;
}

export async function cargarSpots() {
    const mensaje = $("#spotsMessage");

    try {
        mensaje.classList.add("hidden");

        await cargarCatalogoSpots();

        renderizarPatios();
        renderizarSpots();

    } catch (error) {
        mensaje.textContent = error.message;
        mensaje.classList.remove("hidden");
    }
}

export function actualizarSelectorRegistro(patio, area) {
    const selector = $("#spot");

    selector.innerHTML = '<option value="">Selecciona un cajón</option>';
    selector.value = "";
    selector.disabled = true;

    if (!patio || !area) return;

    const disponibles = spots
        .filter(spot =>
            spot.patio === patio &&
            spot.area === area &&
            spot.estado === "Disponible"
        )
        .sort((a, b) => Number(a.numero) - Number(b.numero));

    disponibles.forEach(spot => {
        const opcion = document.createElement("option");
        opcion.value = spot.id;
        opcion.textContent = `${spot.numero_visual} — ${spot.estado}`;
        opcion.dataset.numero = spot.numero;
        opcion.dataset.estado = spot.estado;
        selector.appendChild(opcion);
    });
    selector.disabled = disponibles.length === 0;
}

function claseEstado(estado) {
    return estado === "Ocupado" ? "ocupado" : "disponible";
}

function contarPorEstado(lista) {
    return {
        total: lista.length,
        ocupados: lista.filter(spot => spot.estado === "Ocupado").length,
        disponibles: lista.filter(spot => spot.estado === "Disponible").length
    };
}

// Botones de patio (T-REX / FÓSIL), generados con los patios del catálogo
function renderizarPatios() {
    const patios = [...new Set(spots.map(spot => spot.patio))]
        .sort((a, b) => a.localeCompare(b, "es"));

    if (!patios.includes(patioActivo)) {
        patioActivo = patios[0] || "";
    }

    const contenedor = $("#spotsPatioTabs");

    contenedor.innerHTML = patios.map(patio => `
        <button
            type="button"
            class="patio-tab ${patio === patioActivo ? "active" : ""}"
            data-patio="${patio}"
            aria-pressed="${patio === patioActivo}"
        >${patio}</button>
    `).join("");
}

// Pinta una zona sombreada por cada área del patio activo
function renderizarSpots() {
    const delPatio = spots.filter(spot => spot.patio === patioActivo);

    // Resumen del patio seleccionado (mismos ids de siempre)
    const resumen = contarPorEstado(delPatio);

    $("#spotsTotal").textContent = resumen.total;
    $("#spotsOccupied").textContent = resumen.ocupados;
    $("#spotsAvailable").textContent = resumen.disponibles;

    // Agrupar por zona o fila
    const areas = [...new Set(delPatio.map(spot => spot.area))]
        .sort((a, b) => String(a).localeCompare(String(b), "es", { numeric: true }));

    const contenedor = $("#spotsMap");
    contenedor.innerHTML = "";
    contenedor.classList.add("has-zones");

    if (areas.length === 0) {
        contenedor.innerHTML =
            '<p class="empty-state">No hay spots para este patio.</p>';
        return;
    }

    const fragmento = document.createDocumentFragment();

    areas.forEach(area => {
        const delArea = delPatio
            .filter(spot => spot.area === area)
            .sort((a, b) => Number(a.numero) - Number(b.numero));

        const conteo = contarPorEstado(delArea);

        const zona = document.createElement("section");
        zona.className = "spot-zone";

        const encabezado = document.createElement("header");
        encabezado.className = "spot-zone-head";

        const titulo = document.createElement("h3");
        titulo.textContent = area;

        const detalle = document.createElement("span");
        detalle.textContent =
            `${conteo.total} spots · ${conteo.disponibles} disp. · ${conteo.ocupados} ocup.`;

        encabezado.append(titulo, detalle);

        const cuadricula = document.createElement("div");
        cuadricula.className = "spot-zone-grid";

        delArea.forEach(spot => {
            const elemento = document.createElement("button");

            elemento.type = "button";
            elemento.className = `spot-item ${claseEstado(spot.estado)}`;
            elemento.textContent = spot.numero_visual;
            elemento.title =
                `${spot.patio} · ${spot.area} · Spot ${spot.numero_visual} · ${spot.estado}`;

            cuadricula.appendChild(elemento);
        });

        zona.append(encabezado, cuadricula);
        fragmento.appendChild(zona);
    });

    contenedor.appendChild(fragmento);
}

export function inicializarSpots() {
    $("#spotsPatioTabs").addEventListener("click", event => {
        const boton = event.target.closest("[data-patio]");

        if (!boton) return;

        patioActivo = boton.dataset.patio;
        renderizarPatios();
        renderizarSpots();
    });
}