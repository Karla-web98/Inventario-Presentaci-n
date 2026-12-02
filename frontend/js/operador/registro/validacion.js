"use strict";

const ubicacionesPorPatio = {
    "T-REX": ["Zona A", "Zona B", "Zona C", "Zona D"],
    "FÓSIL": ["Fila 1", "Fila 2", "Fila 3", "Fila 4"]
};

export function validarDatosContenedor(datos) {
    const errores = [];

    const numero = String(datos.numero || "").trim().toUpperCase();

    if (!numero) {
        errores.push("Ingresa el número del contenedor.");
    } else if (!/^[A-Z0-9]{4,20}$/.test(numero)) {
        errores.push("El número debe contener entre 4 y 20 letras o números.");
    }

    if (!datos.carrier?.trim()) {
        errores.push("Selecciona o ingresa el carrier.");
    }

    if (!datos.estado) {
        errores.push("Selecciona el estado del contenedor.");
    }

    if (!datos.patio) {
        errores.push("Selecciona el patio.");
    }

    const ubicacionesPermitidas = ubicacionesPorPatio[datos.patio] || [];

    if (!datos.ubicacion) {
        errores.push("Selecciona la ubicación.");
    } else if (!ubicacionesPermitidas.includes(datos.ubicacion)) {
        errores.push("La ubicación no corresponde al patio seleccionado.");
    }

    if (!datos.spot_id) {
        errores.push("Selecciona un cajón.");
    }

    if (!datos.spot || !Number.isInteger(Number(datos.spot)) || Number(datos.spot) < 1) {
        errores.push("El número del cajón seleccionado no es válido.");
    }

    if (!["Disponible", "Sin revisar"].includes(datos.spot_estado)) {
        errores.push("El cajón seleccionado no está disponible.");
    }

    if (
        datos.spot_estado === "Sin revisar" &&
        datos.confirmar_vacio_destino !== true
    ) {
        errores.push("Debes confirmar que verificaste físicamente que el cajón está vacío.");
    }

    return {
        valido: errores.length === 0,
        errores
    };
}

export function obtenerDatosFormulario() {
    const selectorSpot = document.querySelector("#spot");
    const opcionSpot = selectorSpot?.selectedOptions[0];

    return {
        numero: document.querySelector("#containerNumber")?.value.trim() || "",
        carrier: document.querySelector("#carrier")?.value.trim() || "",
        estado: document.querySelector("#containerStatus")?.value || "",
        ubicacion: document.querySelector("#location")?.value || "",
        patio: document.querySelector("#yard")?.value || "",

        spot_id: selectorSpot?.value || "",
        spot: opcionSpot?.dataset.numero || "",
        spot_estado: opcionSpot?.dataset.estado || "",

        confirmar_vacio_destino:
            document.querySelector("#confirmSpotEmpty")?.checked === true,

        observaciones:
            document.querySelector("#observations")?.value.trim() || ""
    };
}