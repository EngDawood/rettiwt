// "form-data" for Workers: native FormData, which turns the Buffer that rettiwt
// appends for media uploads into text and corrupts it, so wrap bytes in a Blob.
export default class extends FormData {
  append(name, value) {
    if (value instanceof Uint8Array) super.append(name, new Blob([value]), "blob");
    else super.append(name, value);
  }
}
