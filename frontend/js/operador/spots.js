
const $ = selector => document.querySelector(selector);

let spots = [];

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

        $("#spotsTotal").textContent = spots.length;
        $("#spotsOccupied").textContent = spots.filter(
            spot => spot.estado === "Ocupado"
        ).length;
        $("#spotsAvailable").textContent = spots.filter(
            spot => spot.estado === "Disponible"
        ).length;
        $("#spotsUnreviewed").textContent = spots.filter(
            spot => spot.estado === "Sin revisar"
        ).length;

        actualizarAreas();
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
            spot.estado !== "Ocupado"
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
function actualizarAreas() {
    const patio = $("#spotsPatio").value;
    const selector = $("#spotsArea");
    const areas = [...new Set(
        spots
            .filter(spot => !patio || spot.patio === patio)
            .map(spot => spot.area)
    )];
    selector.innerHTML = '<option value="">Todas</option>';
    areas.forEach(area => {
        const opcion = document.createElement("option");
        opcion.value = area;
        opcion.textContent = area;
        selector.appendChild(opcion);
    });
}

function renderizarSpots() {
    const patio = $("#spotsPatio").value;
    const area = $("#spotsArea").value;

    const filtrados = spots.filter(spot =>
        (!patio || spot.patio === patio) &&
        (!area || spot.area === area)
    );
    const contenedor = $("#spotsMap");
    contenedor.innerHTML = "";
    const fragmento = document.createDocumentFragment();
    filtrados.forEach(spot => {
        const elemento = document.createElement("button");

        elemento.type = "button";
        elemento.className = `spot-item ${claseEstado(spot.estado)}`;
        elemento.textContent = spot.numero_visual;
        elemento.title =
            `${spot.patio} · ${spot.area} · Spot ${spot.numero_visual} · ${spot.estado}`;

        fragmento.appendChild(elemento);
    });

    contenedor.appendChild(fragmento);
}
function claseEstado(estado) {
    if (estado === "Ocupado") return "ocupado";
    if (estado === "Disponible") return "disponible";
    return "sin-revisar";
}
export function inicializarSpots() {
    $("#spotsPatio").addEventListener("change", () => {
        actualizarAreas();
        renderizarSpots();
    });

    $("#spotsArea").addEventListener("change", renderizarSpots);
}