import os
import time
import uuid

import cloudinary
import cloudinary.uploader
import requests

from urllib.parse import urlparse
import unicodedata

from flask import Blueprint, jsonify, request, Response
from sqlalchemy import desc, func, or_
from sqlalchemy.orm import selectinload

from backend.database import db
from backend.models import (
    Contenedor,
    Fotografia,
    HistorialModificacion,
    SpotInventario,
    MovimientoSpot,
    ahora_utc
)

contenedores_bp = Blueprint("contenedores", __name__)


# ============================================================
# CONFIGURACIÓN DE CLOUDINARY
# ============================================================

def configurar_cloudinary():
    cloud_name = os.getenv("CLOUDINARY_CLOUD_NAME")
    api_key = os.getenv("CLOUDINARY_API_KEY")
    api_secret = os.getenv("CLOUDINARY_API_SECRET")

    if not all([cloud_name, api_key, api_secret]):
        raise RuntimeError("Cloudinary no está configurado.")

    cloudinary.config(
        cloud_name=cloud_name,
        api_key=api_key,
        api_secret=api_secret,
        secure=True
    )


# ============================================================
# SUBIR FOTOGRAFÍA
# ============================================================

def subir_fotografia(foto, contenedor_id, categoria, orden=0):
    if not isinstance(foto, dict):
        raise ValueError("Formato de fotografía no válido.")

    data = foto.get("data")
    nombre = str(foto.get("nombre") or "fotografia.jpg")
    tipo = str(foto.get("tipo") or "image/jpeg")

    if tipo not in ("image/jpeg", "image/png", "image/webp"):
        raise ValueError("El formato de fotografía no está permitido.")

    if not isinstance(data, str) or not data.startswith("data:image/"):
        raise ValueError("La fotografía no contiene una imagen válida.")

    resultado = cloudinary.uploader.upload(
        data,
        folder="inventario/contenedores",
        resource_type="image",
        public_id=f"{contenedor_id}_{categoria}_{uuid.uuid4().hex}",
        overwrite=False,
        timeout=30
    )

    return Fotografia(
        id=str(uuid.uuid4()),
        categoria=categoria,
        nombre=nombre,
        url=resultado["secure_url"],
        public_id=resultado["public_id"],
        tipo_mime=tipo,
        tamano_bytes=resultado.get("bytes"),
        orden=orden
    )

# ============================================================
# SERIALIZAR CONTENEDOR
# ============================================================
def serializar_contenedor(contenedor):
    registro = {
        "id": contenedor.id,
        "numero": contenedor.numero,
        "carrier": contenedor.carrier,
        "estado": contenedor.estado,
        "ubicacion": contenedor.ubicacion,
        "patio": contenedor.patio,
        "spot": contenedor.spot,
        "observaciones": contenedor.observaciones,
        "operador": contenedor.operador,
        "fecha": contenedor.fecha,
        "hora": contenedor.hora,
        "fechaRegistro": (
            contenedor.fecha_registro.isoformat()
            if contenedor.fecha_registro else None
        ),
        "ultimaModificacion": (
            contenedor.ultima_modificacion.isoformat()
            if contenedor.ultima_modificacion else None
        )
    }

    if isinstance(contenedor.datos_extra, dict):
        registro.update(contenedor.datos_extra)
        registro["id"] = contenedor.id

    fotografias = sorted(
        contenedor.fotografias,
        key=lambda foto: foto.orden or 0
    )

    registro["fotografias"] = [
        {
            "id": foto.id,
            "nombre": foto.nombre,
            "tipo": foto.tipo_mime,
            "data": foto.url
        }
        for foto in fotografias
        if foto.categoria == "general"
    ]

    sello = next(
        (
            foto for foto in fotografias
            if foto.categoria == "sello"
        ),
        None
    )

    registro["fotografiaSello"] = (
        {
            "id": sello.id,
            "nombre": sello.nombre,
            "tipo": sello.tipo_mime,
            "data": sello.url
        }
        if sello else None
    )

    return registro


# ============================================================
# LISTAR CONTENEDORES
# ============================================================

@contenedores_bp.route("/api/contenedores", methods=["GET"])
def listar_contenedores():
    try:
        registros = (
            Contenedor.query
            .options(selectinload(Contenedor.fotografias))
            .order_by(desc(Contenedor.fecha_registro))
            .all()
        )

        return jsonify({
            "ok": True,
            "registros": [
                serializar_contenedor(registro)
                for registro in registros
            ]
        })

    except Exception as error:
        db.session.rollback()

        print(
            f"Error al consultar contenedores: {error}",
            flush=True
        )

        return jsonify({
            "ok": False,
            "error": "No fue posible consultar el inventario."
        }), 500


# ============================================================
# RESUMEN LIGERO PARA DASHBOARD DEL OPERADOR
# ============================================================

@contenedores_bp.route(
    "/api/contenedores/resumen-operador",
    methods=["GET"]
)
def resumen_operador():
    try:
        # Contar contenedores sin cargar sus registros completos.
        total_contenedores = (
            db.session.query(func.count(Contenedor.id)).scalar() or 0
        )

        # Contar fotografías sin descargar sus URL.
        total_fotografias = (
            db.session.query(func.count(Fotografia.id)).scalar() or 0
        )

        # Consultar solamente los cinco registros más recientes.
        recientes = (
            db.session.query(
                Contenedor.id,
                Contenedor.numero,
                Contenedor.carrier,
                Contenedor.estado,
                Contenedor.ubicacion,
                Contenedor.spot,
                Contenedor.fecha,
                Contenedor.hora
            )
            .order_by(desc(Contenedor.fecha_registro))
            .limit(5)
            .all()
        )

        registros_recientes = [
            {
                "id": registro.id,
                "numero": registro.numero,
                "carrier": registro.carrier,
                "estado": registro.estado,
                "ubicacion": registro.ubicacion,
                "spot": registro.spot,
                "fecha": registro.fecha,
                "hora": registro.hora
            }
            for registro in recientes
        ]

        ultimo_registro = (
            {
                "fecha": registros_recientes[0]["fecha"],
                "hora": registros_recientes[0]["hora"]
            }
            if registros_recientes else None
        )

        return jsonify({
            "ok": True,
            "totalContenedores": total_contenedores,
            "totalFotografias": total_fotografias,
            "ultimoRegistro": ultimo_registro,
            "registrosRecientes": registros_recientes
        })

    except Exception as error:
        db.session.rollback()

        print(
            f"Error al consultar resumen del operador: {error}",
            flush=True
        )

        return jsonify({
            "ok": False,
            "error": "No fue posible consultar el resumen del inventario."
        }), 500

# ============================================================
# BUSCAR CONTENEDORES PARA ASIGNAR A SPOTS
# ============================================================

@contenedores_bp.route(
    "/api/contenedores/buscar-spot",
    methods=["GET"]
)
def buscar_contenedores_spot():
    try:
        termino = (request.args.get("q") or "").strip()

        if len(termino) < 2:
            return jsonify({
                "ok": True,
                "registros": []
            })

        busqueda = f"%{termino}%"

        registros = (
            db.session.query(
                Contenedor.id,
                Contenedor.numero,
                Contenedor.carrier,
                Contenedor.estado,
                Contenedor.patio,
                Contenedor.ubicacion,
                Contenedor.spot
            )
            .filter(
                or_(
                    Contenedor.numero.ilike(busqueda),
                    Contenedor.carrier.ilike(busqueda)
                )
            )
            .order_by(Contenedor.numero.asc())
            .limit(30)
            .all()
        )

        return jsonify({
            "ok": True,
            "registros": [
                {
                    "id": registro.id,
                    "numero": registro.numero,
                    "carrier": registro.carrier,
                    "estado": registro.estado,
                    "patio": registro.patio,
                    "ubicacion": registro.ubicacion,
                    "spot": registro.spot
                }
                for registro in registros
            ]
        })

    except Exception as error:
        db.session.rollback()

        print(
            f"Error al buscar contenedores para Spots: {error}",
            flush=True
        )

        return jsonify({
            "ok": False,
            "error": "No fue posible buscar contenedores."
        }), 500

# ============================================================
# VERIFICAR DUPLICADO POR NÚMERO + CARRIER
# ============================================================
@contenedores_bp.route(
    "/api/contenedores/verificar/<string:numero>",
    methods=["GET"]
)
def verificar_contenedor(numero):
    try:
        numero = str(numero or "").strip().upper()
        carrier = str(request.args.get("carrier") or "").strip().upper()

        if not numero or not carrier:
            return jsonify({
                "ok": False,
                "error": "El número y el Carrier son obligatorios."
            }), 400

        existe = db.session.query(
            Contenedor.id
        ).filter(
            func.upper(func.trim(Contenedor.numero)) == numero,
            func.upper(func.trim(Contenedor.carrier)) == carrier
        ).first() is not None

        return jsonify({
            "ok": True,
            "existe": existe
        })

    except Exception as error:
        db.session.rollback()

        print(
            f"Error al verificar contenedor: {error}",
            flush=True
        )

        return jsonify({
            "ok": False,
            "error": "No fue posible verificar el contenedor."
        }), 500


# ============================================================
# REGISTRAR CONTENEDOR
# ============================================================

@contenedores_bp.route("/api/contenedores", methods=["POST"])
def registrar_contenedor():
    subidas = []
    inicio = time.perf_counter()
    numero = "PENDIENTE"
    commit_realizado = False

    def medir(mensaje):
        segundos = time.perf_counter() - inicio

        print(
            f"[REGISTRO {numero}] {mensaje}: {segundos:.2f} segundos",
            flush=True
        )

    try:
        datos = request.get_json(silent=True)

        if not isinstance(datos, dict):
            return jsonify({
                "ok": False,
                "error": "Los datos del registro no son válidos."
            }), 400

        # Normalizar número y Carrier.
        numero = str(datos.get("numero") or "").strip().upper()
        carrier = str(datos.get("carrier") or "").strip().upper()

        medir("Datos recibidos")

        if not numero:
            return jsonify({
                "ok": False,
                "error": "El número del contenedor es obligatorio."
            }), 400

        if not carrier:
            return jsonify({
                "ok": False,
                "error": "El Carrier es obligatorio."
            }), 400

        # Comprobar duplicado por número + Carrier.
        duplicado = db.session.query(
            Contenedor.id
        ).filter(
            func.upper(func.trim(Contenedor.numero)) == numero,
            func.upper(func.trim(Contenedor.carrier)) == carrier
        ).first()

        if duplicado:
            return jsonify({
                "ok": False,
                "error": (
                    "Ya existe un contenedor registrado "
                    "con ese número y Carrier."
                )
            }), 409
# Validar y bloquear el Spot seleccionado.
        spot_id = str(datos.get("spot_id") or "").strip()

        confirmar_vacio = (
            datos.get("confirmar_vacio_destino") is True
        )

        if not spot_id:
            return jsonify({
                "ok": False,
                "error": "Debes seleccionar un Spot."
            }), 400

        spot_seleccionado = (
            SpotInventario.query
            .filter_by(id=spot_id)
            .with_for_update()
            .first()
        )

        if not spot_seleccionado:
            return jsonify({
                "ok": False,
                "error": "El Spot seleccionado no existe."
            }), 404

        if (
            spot_seleccionado.patio != datos.get("patio")
            or spot_seleccionado.area != datos.get("ubicacion")
        ):
            return jsonify({
                "ok": False,
                "error": "El Spot no corresponde al patio y ubicación seleccionados."
            }), 409

        if spot_seleccionado.estado == "Ocupado":
            return jsonify({
                "ok": False,
                "error": "El Spot seleccionado ya está ocupado. Elige otro."
            }), 409

        if spot_seleccionado.estado == "Sin revisar":
            if not confirmar_vacio:
                return jsonify({
                    "ok": False,
                    "error": (
                        "Debes confirmar físicamente que el Spot "
                        "está vacío antes de asignarlo."
                    )
                }), 409

        elif spot_seleccionado.estado != "Disponible":
            return jsonify({
                "ok": False,
                "error": "El estado del Spot no es válido."
            }), 409

        fotos_generales = datos.get("fotografias") or []
        foto_sello = datos.get("fotografiaSello")

        if (
            not isinstance(fotos_generales, list)
            or len(fotos_generales) > 5
        ):
            return jsonify({
                "ok": False,
                "error": "Puedes registrar un máximo de 5 fotografías generales."
            }), 400

        if len(fotos_generales) < 1:
            return jsonify({
                "ok": False,
                "error": "Debes agregar al menos una fotografía."
            }), 400

        configurar_cloudinary()
        medir("Cloudinary configurado")

        contenedor_id = str(uuid.uuid4())

        campos = {
            "numero",
            "carrier",
            "estado",
            "ubicacion",
            "patio",
            "spot",
            "spot_id",
            "spot_estado",
            "confirmar_vacio_destino",
            "observaciones",
            "operador",
            "fecha",
            "hora"
        }
        registro = Contenedor(
            id=contenedor_id,
            numero=numero,
            carrier=carrier,
            estado=datos.get("estado"),
            ubicacion=datos.get("ubicacion"),
            patio=datos.get("patio"),
            spot=str(spot_seleccionado.numero).zfill(3),
            observaciones=datos.get("observaciones"),
            operador=datos.get("operador"),
            fecha=datos.get("fecha"),
            hora=datos.get("hora"),
            datos_extra={
                clave: valor
                for clave, valor in datos.items()
                if clave not in campos
                and clave not in (
                    "fotografias",
                    "fotografiaSello"
                )
            }
        )

        # Subir fotografías generales.
        for indice, foto in enumerate(fotos_generales):
            fotografia = subir_fotografia(
                foto,
                contenedor_id,
                "general",
                indice
            )

            fotografia.contenedor = registro
            subidas.append(fotografia)

            medir(
                f"Fotografía general {indice + 1} subida"
            )

        # Subir fotografía del sello, si existe.
        if foto_sello:
            fotografia = subir_fotografia(
                foto_sello,
                contenedor_id,
                "sello"
            )

            fotografia.contenedor = registro
            subidas.append(fotografia)

            medir("Fotografía del sello subida")

# Asignar el Spot al nuevo contenedor.
        ahora = ahora_utc()
        operador = str(datos.get("operador") or "Operador").strip()

        movimiento = MovimientoSpot(
            id=str(uuid.uuid4()),
            contenedor_id=contenedor_id,
            numero_contenedor=numero,
            carrier=carrier,
            tipo_movimiento="Asignación",
            patio_nuevo=spot_seleccionado.patio,
            area_nueva=spot_seleccionado.area,
            spot_nuevo=spot_seleccionado.numero,
            estado_anterior=spot_seleccionado.estado,
            estado_nuevo="Ocupado",
            actor_nombre=operador,
            actor_perfil="Operador",
            observaciones=datos.get("observaciones"),
            fecha_hora=ahora
        )

        spot_seleccionado.estado = "Ocupado"
        spot_seleccionado.contenedor_id = contenedor_id
        spot_seleccionado.ultima_revision = ahora
        spot_seleccionado.revisado_por = operador

        # Guardar contenedor, fotografías, movimiento y Spot
        # dentro de una sola transacción.
        db.session.add(registro)
        db.session.add_all(subidas)
        db.session.add(movimiento)
        db.session.commit()

        commit_realizado = True

        medir("Registro confirmado en PostgreSQL")

        # Preparar respuesta.
        respuesta = serializar_contenedor(registro)

        medir("Respuesta preparada")

        return jsonify({
            "ok": True,
            "mensaje": "Contenedor registrado correctamente.",
            "registro": respuesta
        }), 201

    except Exception as error:
        if not commit_realizado:
            db.session.rollback()

        print(
            f"[REGISTRO {numero}] Error al registrar contenedor: {error}",
            flush=True
        )

        # Limpiar imágenes únicamente si la transacción
        # todavía no se confirmó en PostgreSQL.
        if not commit_realizado:
            for foto in subidas:
                if foto.public_id:
                    try:
                        cloudinary.uploader.destroy(
                            foto.public_id,
                            resource_type="image",
                            timeout=15
                        )

                    except Exception as error_cloudinary:
                        print(
                            "No se pudo limpiar una imagen:",
                            error_cloudinary,
                            flush=True
                        )

        mensaje = str(error).lower()

        if (
            "duplicate key" in mensaje
            or "unique constraint" in mensaje
        ):
            return jsonify({
                "ok": False,
                "error": (
                    "Ya existe un contenedor registrado "
                    "con ese número y Carrier."
                )
            }), 409

        return jsonify({
            "ok": False,
            "error": (
                "No fue posible guardar el contenedor. "
                "Inténtalo nuevamente."
            )
        }), 500


# ============================================================
# EDITAR CONTENEDOR
# ============================================================

@contenedores_bp.route(
    "/api/contenedores/<string:contenedor_id>",
    methods=["PUT"]
)
def editar_contenedor(contenedor_id):
    subidas = []
    commit_realizado = False

    try:
        datos = request.get_json(silent=True)

        if not isinstance(datos, dict):
            return jsonify({
                "ok": False,
                "error": "Los datos de edición no son válidos."
            }), 400

        registro = db.session.get(
            Contenedor,
            contenedor_id
        )

        if not registro:
            return jsonify({
                "ok": False,
                "error": "El contenedor no existe."
            }), 404

        # Identificar el perfil declarado por el frontend.
        perfil_actor = str(
            datos.get("perfilActor") or ""
        ).strip()

        actor_nombre = str(
            datos.get("actorNombre") or ""
        ).strip() or None

        if perfil_actor not in ("Operador", "Administrador"):
            return jsonify({
                "ok": False,
                "error": "El perfil que realiza la modificación no es válido."
            }), 400

        # El número, operador y fecha original nunca se modifican.
        carrier = str(
            datos.get("carrier") or ""
        ).strip().upper()

        estado = str(
            datos.get("estado") or ""
        ).strip()

        if not carrier:
            return jsonify({
                "ok": False,
                "error": "El Carrier es obligatorio."
            }), 400

        if not estado:
            return jsonify({
                "ok": False,
                "error": "El Status es obligatorio."
            }), 400

                # Validar Status permitido.
        estados_permitidos = {
            "vacio": "Vacío",
            "cargado prod": "Cargado Prod",
            "equipo vacio": "Equipo vacío",
            "danado": "Dañado"
        }

        estado_normalizado = unicodedata.normalize(
            "NFD",
            estado
        )

        estado_normalizado = "".join(
            caracter
            for caracter in estado_normalizado
            if unicodedata.category(caracter) != "Mn"
        ).lower().strip()

        if estado_normalizado not in estados_permitidos:
            return jsonify({
                "ok": False,
                "error": "El Status seleccionado no es válido."
            }), 400

        estado = estados_permitidos[estado_normalizado]

        # Validar Patio y Ubicación.
        ubicaciones_por_patio = {
            "T-REX": [
                "Zona A",
                "Zona B",
                "Zona C",
                "Zona D"
            ],
            "FÓSIL": [
                "Fila 1",
                "Fila 2",
                "Fila 3",
                "Fila 4"
            ]
        }

        patio = str(datos.get("patio") or "").strip()
        ubicacion = str(datos.get("ubicacion") or "").strip()

        if patio not in ubicaciones_por_patio:
            return jsonify({
                "ok": False,
                "error": "El Patio seleccionado no es válido."
            }), 400

        if ubicacion not in ubicaciones_por_patio[patio]:
            return jsonify({
                "ok": False,
                "error": "La Ubicación no corresponde al Patio seleccionado."
            }), 400

        # Spot es texto y admite hasta 50 caracteres.
        spot = str(datos.get("spot") or "").strip() or None

        if spot and len(spot) > 50:
            return jsonify({
                "ok": False,
                "error": "El Spot no puede superar los 50 caracteres."
            }), 400

        observaciones = (
            str(datos.get("observaciones") or "").strip() or None
        )

        # Validar duplicado por número + Carrier,
        # excluyendo el contenedor que se está editando.
        duplicado = db.session.query(
            Contenedor.id
        ).filter(
            func.upper(func.trim(Contenedor.numero))
            == registro.numero.strip().upper(),
            func.upper(func.trim(Contenedor.carrier))
            == carrier,
            Contenedor.id != contenedor_id
        ).first()

        if duplicado:
            return jsonify({
                "ok": False,
                "error": (
                    "Ya existe un contenedor registrado "
                    "con ese número y Carrier."
                )
            }), 409

        # Validar si el Status requiere fotografía del sello.
        requiere_sello = estado_normalizado in (
            "cargado prod",
            "equipo vacio",
            "danado"
        )

        estado_normalizado = "".join(
            caracter
            for caracter in estado_normalizado
            if unicodedata.category(caracter) != "Mn"
        ).lower().strip()

        requiere_sello = estado_normalizado in (
            "cargado prod",
            "equipo vacio",
            "danado"
        )

        fotos_generales = datos.get("fotografias")
        foto_sello = datos.get("fotografiaSello")

        if not isinstance(fotos_generales, list):
            return jsonify({
                "ok": False,
                "error": "La lista de fotografías no es válida."
            }), 400

        if not 1 <= len(fotos_generales) <= 5:
            return jsonify({
                "ok": False,
                "error": (
                    "Debes conservar al menos una "
                    "y máximo cinco fotografías generales."
                )
            }), 400

        # Recuperar las fotografías que ya pertenecen al registro.
        fotos_actuales = list(registro.fotografias)

        fotos_actuales_por_id = {
            foto.id: foto
            for foto in fotos_actuales
        }

        # Validar y separar fotografías generales conservadas
        # de las fotografías nuevas.
        fotos_generales_conservadas = []
        fotos_generales_nuevas = []

        for foto in fotos_generales:
            if not isinstance(foto, dict):
                return jsonify({
                    "ok": False,
                    "error": "Una fotografía general no es válida."
                }), 400

            foto_id = foto.get("id")

            if foto_id:
                existente = fotos_actuales_por_id.get(
                    str(foto_id)
                )

                if (
                    not existente
                    or existente.categoria != "general"
                ):
                    return jsonify({
                        "ok": False,
                        "error": "Una fotografía no pertenece a este contenedor."
                    }), 400

                fotos_generales_conservadas.append(existente)

            else:
                fotos_generales_nuevas.append(foto)

        # Validar fotografía del sello conservada o nueva.
        sello_conservado = None
        sello_nuevo = None

        if foto_sello:
            if not isinstance(foto_sello, dict):
                return jsonify({
                    "ok": False,
                    "error": "La fotografía del sello no es válida."
                }), 400

            sello_id = foto_sello.get("id")

            if sello_id:
                sello_conservado = fotos_actuales_por_id.get(
                    str(sello_id)
                )

                if (
                    not sello_conservado
                    or sello_conservado.categoria != "sello"
                ):
                    return jsonify({
                        "ok": False,
                        "error": "La fotografía del sello no pertenece a este contenedor."
                    }), 400
            else:
                sello_nuevo = foto_sello

        if requiere_sello and not (
            sello_conservado or sello_nuevo
        ):
            return jsonify({
                "ok": False,
                "error": (
                    "El Status seleccionado requiere "
                    "una fotografía del sello."
                )
            }), 400

        # Capturar valores anteriores para la auditoría.
        campos_editables = (
            "carrier",
            "estado",
            "ubicacion",
            "patio",
            "spot",
            "observaciones"
        )

        cambios = {}

        valores_nuevos = {
            "carrier": carrier,
            "estado": estado,
            "ubicacion": ubicacion,
            "patio": patio,
            "spot": spot,
            "observaciones": observaciones
        }

        for campo in campos_editables:
            anterior = getattr(registro, campo)
            nuevo = valores_nuevos[campo]

            if anterior != nuevo:
                cambios[campo] = {
                    "anterior": anterior,
                    "nuevo": nuevo
                }

        # Preparar las fotografías que permanecerán.
        fotos_finales = (
            fotos_generales_conservadas
            + ([sello_conservado] if sello_conservado else [])
        )

        fotos_nuevas_count = (
            len(fotos_generales_nuevas)
            + (1 if sello_nuevo else 0)
        )

        ids_fotos_anteriores = {
            foto.id for foto in fotos_actuales
        }

        ids_fotos_conservadas = {
            foto.id for foto in fotos_finales
        }

        fotos_modificadas = (
            ids_fotos_anteriores != ids_fotos_conservadas
            or bool(fotos_generales_nuevas)
            or bool(sello_nuevo)
        )

        if fotos_modificadas:
            cambios["fotografias"] = {
                "generales_anteriores": sum(
                    1 for foto in fotos_actuales
                    if foto.categoria == "general"
                ),
                "generales_nuevas": len(fotos_generales),
                "sello_anterior": any(
                    foto.categoria == "sello"
                    for foto in fotos_actuales
                ),
                "sello_nuevo": bool(
                    sello_conservado or sello_nuevo
                )
            }


        # Subir únicamente las fotografías nuevas.
        if fotos_generales_nuevas or sello_nuevo:
            configurar_cloudinary()

        for indice, foto in enumerate(fotos_generales_conservadas):
            foto.orden = indice

        for indice, foto in enumerate(fotos_generales_nuevas):
            fotografia = subir_fotografia(
                foto,
                contenedor_id,
                "general",
                len(fotos_generales_conservadas) + indice
            )

            db.session.add(fotografia)
            fotografia.contenedor = registro
            subidas.append(fotografia)

        if sello_nuevo:
            fotografia = subir_fotografia(
                sello_nuevo,
                contenedor_id,
                "sello"
            )

            db.session.add(fotografia)
            fotografia.contenedor = registro
            subidas.append(fotografia)

        # Eliminar de PostgreSQL las fotografías que ya no se conservan.
        ids_conservados = {
            foto.id
            for foto in fotos_finales
        }

        for foto in fotos_actuales:
            if foto.id not in ids_conservados:
                db.session.delete(foto)

        # Aplicar únicamente los campos permitidos.
        for campo, valor in valores_nuevos.items():
            setattr(registro, campo, valor)

        # Registrar fecha y hora de modificación.
        ahora = ahora_utc()
        registro.ultima_modificacion = ahora

        # Registrar auditoría.
        auditoria = HistorialModificacion(
            id=str(uuid.uuid4()),
            contenedor_id=registro.id,
            numero=registro.numero,
            perfil_actor=perfil_actor,
            actor_nombre=actor_nombre,
            fecha_hora=ahora,
            cambios=cambios
        )

        db.session.add(auditoria)
        db.session.commit()

        commit_realizado = True

        return jsonify({
            "ok": True,
            "mensaje": "Contenedor actualizado correctamente.",
            "registro": serializar_contenedor(registro)
        }), 200

    except Exception as error:
        if not commit_realizado:
            db.session.rollback()

            # Limpiar únicamente las imágenes nuevas
            # si la transacción no llegó a confirmarse.
            for foto in subidas:
                if foto.public_id:
                    try:
                        cloudinary.uploader.destroy(
                            foto.public_id,
                            resource_type="image",
                            timeout=15
                        )
                    except Exception as error_cloudinary:
                        print(
                            "No se pudo limpiar una imagen nueva:",
                            error_cloudinary,
                            flush=True
                        )

        print(
            f"Error al editar contenedor {contenedor_id}: {error}",
            flush=True
        )

        mensaje = str(error).lower()

        if (
            "duplicate key" in mensaje
            or "unique constraint" in mensaje
        ):
            return jsonify({
                "ok": False,
                "error": (
                    "Ya existe un contenedor registrado "
                    "con ese número y Carrier."
                )
            }), 409

        return jsonify({
            "ok": False,
            "error": "No fue posible actualizar el contenedor."
        }), 500

# ============================================================
# ELIMINAR CONTENEDOR
# ============================================================

@contenedores_bp.route(
    "/api/contenedores/<string:contenedor_id>",
    methods=["DELETE"]
)
def eliminar_contenedor(contenedor_id):
    try:
        datos = request.get_json(silent=True) or {}

        perfil_actor = str(
            datos.get("perfilActor") or ""
        ).strip()

        actor_nombre = str(
            datos.get("actorNombre") or ""
        ).strip() or "Administrador"

        if perfil_actor != "Administrador":
            return jsonify({
                "ok": False,
                "error": "No tienes permiso para eliminar contenedores."
            }), 403

        registro = db.session.get(
            Contenedor,
            contenedor_id
        )

        if not registro:
            return jsonify({
                "ok": False,
                "error": "El contenedor no existe."
            }), 404

        ahora = ahora_utc()

        # Bloquear y localizar el Spot asociado.
        spot = (
            db.session.query(SpotInventario)
            .filter_by(contenedor_id=registro.id)
            .with_for_update()
            .first()
        )

        if spot:
            movimiento = MovimientoSpot(
                id=str(uuid.uuid4()),
                contenedor_id=registro.id,
                numero_contenedor=registro.numero,
                carrier=registro.carrier,
                tipo_movimiento="Eliminación",
                patio_anterior=spot.patio,
                area_anterior=spot.area,
                spot_anterior=spot.numero,
                estado_anterior=spot.estado,
                estado_nuevo="Disponible",
                actor_nombre=actor_nombre,
                actor_perfil="Administrador",
                observaciones="Contenedor eliminado del inventario.",
                fecha_hora=ahora
            )

            db.session.add(movimiento)

            # Liberar el Spot antes de eliminar el contenedor.
            spot.estado = "Disponible"
            spot.contenedor_id = None
            spot.ultima_revision = ahora
            spot.revisado_por = actor_nombre

        # Registrar auditoría permanente de eliminación.
        auditoria = HistorialModificacion(
            id=str(uuid.uuid4()),
            contenedor_id=registro.id,
            numero=registro.numero,
            perfil_actor="Administrador",
            actor_nombre=actor_nombre,
            fecha_hora=ahora,
            cambios={
                "accion": "Eliminación",
                "carrier": registro.carrier
            }
        )

        db.session.add(auditoria)

        # Las imágenes permanecen en Cloudinary para conservar
        # las referencias de los cortes históricos.
        db.session.delete(registro)

        # Confirmar todos los cambios juntos.
        db.session.commit()

        return jsonify({
            "ok": True,
            "mensaje": "Contenedor eliminado y Spot liberado correctamente."
        })

    except Exception as error:
        db.session.rollback()

        print(
            "Error al eliminar contenedor:",
            error,
            flush=True
        )

        return jsonify({
            "ok": False,
            "error": "No fue posible eliminar el contenedor."
        }), 500
        
# ============================================================
# PROXY DE FOTOGRAFÍAS PARA EXPORTACIÓN
# ============================================================

@contenedores_bp.route(
    "/api/fotografias/proxy",
    methods=["GET"]
)
def obtener_fotografia_exportacion():
    url = request.args.get("url", "").strip()

    if not url:
        return jsonify({
            "ok": False,
            "error": "No se proporcionó la fotografía."
        }), 400

    try:
        cloud_name = os.getenv(
            "CLOUDINARY_CLOUD_NAME",
            ""
        ).strip()

        parsed = urlparse(url)

        ruta_permitida = f"/{cloud_name}/image/upload/"

        if (
            not cloud_name
            or parsed.scheme != "https"
            or parsed.hostname != "res.cloudinary.com"
            or parsed.port is not None
            or parsed.username is not None
            or parsed.password is not None
            or not parsed.path.startswith(ruta_permitida)
        ):
            return jsonify({
                "ok": False,
                "error": "La dirección de la fotografía no está permitida."
            }), 400

        limite_bytes = 15 * 1024 * 1024

        with requests.get(
            url,
            stream=True,
            timeout=(5, 30),
            allow_redirects=False
        ) as respuesta:

            if respuesta.status_code != 200:
                return jsonify({
                    "ok": False,
                    "error": "No fue posible recuperar la fotografía."
                }), 502

            tipo = respuesta.headers.get(
                "Content-Type",
                ""
            ).split(";")[0].lower()

            if tipo not in (
                "image/jpeg",
                "image/png",
                "image/webp"
            ):
                return jsonify({
                    "ok": False,
                    "error": "El archivo solicitado no es una imagen válida."
                }), 415

            longitud = respuesta.headers.get("Content-Length")

            if longitud and int(longitud) > limite_bytes:
                return jsonify({
                    "ok": False,
                    "error": "La fotografía supera el tamaño permitido."
                }), 413

            contenido = bytearray()

            for fragmento in respuesta.iter_content(
                chunk_size=64 * 1024
            ):
                if not fragmento:
                    continue

                contenido.extend(fragmento)

                if len(contenido) > limite_bytes:
                    return jsonify({
                        "ok": False,
                        "error": "La fotografía supera el tamaño permitido."
                    }), 413

        return Response(
            bytes(contenido),
            mimetype=tipo,
            headers={
                "Cache-Control": "private, max-age=3600"
            }
        )

    except requests.RequestException as error:
        print(
            "Error al recuperar fotografía para Excel:",
            error,
            flush=True
        )

        return jsonify({
            "ok": False,
            "error": "No fue posible conectar con el servicio de fotografías."
        }), 502

    except Exception as error:
        print(
            "Error inesperado en el proxy de fotografías:",
            error,
            flush=True
        )

        return jsonify({
            "ok": False,
            "error": "No fue posible recuperar una fotografía."
        }), 500