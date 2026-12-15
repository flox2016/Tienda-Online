import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método no permitido." }, 405);
  try {
    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const secret = Deno.env.get("PASWORD_TIENDA_ONLINE");
    if (!url || !serviceKey) return json({ error: "Falta configurar Supabase en la función." }, 500);
    if (!secret) return json({ error: "Falta configurar el secreto PASWORD_TIENDA_ONLINE en Supabase." }, 500);

    const body = await req.json();
    if (typeof body.password !== "string" || body.password !== secret) {
      return json({ error: "Contraseña incorrecta." }, 401);
    }

    const db = createClient(url, serviceKey);
    switch (body.action) {
      case "check":
        return json({ ok: true });

      case "create_upload_url": {
        const requested = String(body.path || "");
        if (!requested || requested.includes("..") || requested.startsWith("/") || !/^[a-zA-Z0-9/_-]+\\.[a-zA-Z0-9]+$/.test(requested)) {
          return json({ error: "Ruta de archivo inválida." }, 400);
        }
        const { data, error } = await db.storage.from("massa-tienda").createSignedUploadUrl(requested);
        if (error) throw error;
        return json({ path: data.path, token: data.token });
      }

      case "list": {
        const { data, error } = await db.from("massa_productos").select("*").order("created_at", { ascending: true });
        if (error) throw error;
        return json({ products: data || [] });
      }

      case "save_product": {
        const producto = body.producto || {};
        const nombre = String(producto.nombre || "").trim();
        const precio = Number(producto.precio);
        if (!nombre || !Number.isFinite(precio) || precio < 0) return json({ error: "Nombre o precio inválido." }, 400);
        const payload = {
          nombre,
          descripcion: String(producto.descripcion || "").trim(),
          precio,
          imagen: producto.imagen || null,
          slug: String(producto.slug || "").trim(),
          imagenes: Array.isArray(producto.imagenes) ? producto.imagenes : [],
          fotos_360: Array.isArray(producto.fotos_360) ? producto.fotos_360 : [],
          panorama_360_url: producto.panorama_360_url || null,
          modelos_stl: Array.isArray(producto.modelos_stl) ? producto.modelos_stl : []
        };
        if (!payload.slug) return json({ error: "Falta el enlace único del producto." }, 400);
        let result;
        if (body.id) {
          result = await db.from("massa_productos").update(payload).eq("id", body.id);
        } else {
          result = await db.from("massa_productos").insert(payload);
        }
        if (result.error) throw result.error;
        return json({ ok: true });
      }

      case "delete_product": {
        if (body.id === undefined || body.id === null) return json({ error: "Falta el ID del producto." }, 400);
        const { error } = await db.from("massa_productos").delete().eq("id", body.id);
        if (error) throw error;
        return json({ ok: true });
      }

      case "save_config": {
        const config = {
          id: 1,
          nombre_tienda: String(body.nombre_tienda || "Mi Tienda").trim(),
          tagline: String(body.tagline || "").trim(),
          whatsapp: String(body.whatsapp || "").replace(/[^0-9]/g, ""),
          mensaje: String(body.mensaje || "Hola! Te consulto por {producto} - ${precio}")
        };
        const { error } = await db.from("massa_config").upsert(config, { onConflict: "id" });
        if (error) throw error;
        return json({ ok: true });
      }

      default:
        return json({ error: "Acción desconocida." }, 400);
    }
  } catch (error) {
    console.error("massa-admin:", error);
    return json({ error: error instanceof Error ? error.message : "Error interno." }, 500);
  }
});
