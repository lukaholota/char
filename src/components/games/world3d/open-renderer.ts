import { WebGLRenderer, type WebGLRendererParameters } from "three";

/// BUG-067: на Metal (Mac, iPhone) шейдер із flat-змінною змушує браузер копіювати весь індексний буфер на кожен виклик малювання:
/// тисяча викликів по спільному буферу — гігабайти. «Перша вершина» скасовує копію; flat-значення однакові в усього трикутника.
export function openRenderer(parameters: WebGLRendererParameters): WebGLRenderer {
  const renderer = new WebGLRenderer(parameters);
  const order = renderer.getContext().getExtension("WEBGL_provoking_vertex");
  order?.provokingVertexWEBGL(order.FIRST_VERTEX_CONVENTION_WEBGL);
  return renderer;
}
