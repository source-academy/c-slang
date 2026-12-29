import { NULL_PTR_ADR } from "~src/modules/constants";

// Above any address that the program's memory reaches, so a reference takes no heap space and cannot
// be mistaken for a pointer into memory.
const FIRST_REFERENCE = 0xf0000000;

/** The JavaScript objects that a C program holds references to, as `void *` values. */
export class ForeignObjectRegistry {
  private objects = new Map<number, object>();
  private references = new Map<object, number>();
  private nextReference = FIRST_REFERENCE;

  /** The reference of `obj`, which is the null pointer for `null`. */
  getReference(obj: object | null): number {
    if (obj === null) {
      return NULL_PTR_ADR;
    }
    let reference = this.references.get(obj);
    if (reference === undefined) {
      reference = this.nextReference++;
      this.references.set(obj, reference);
      this.objects.set(reference, obj);
    }
    return reference;
  }

  /** The object behind `reference`. Throws for the null pointer and for anything not referred to. */
  load(reference: number): object {
    // WebAssembly passes its i32 values to JavaScript as signed numbers.
    const unsigned = reference >>> 0;
    if (unsigned === NULL_PTR_ADR) {
      throw Error("Null pointer exception");
    }
    const obj = this.objects.get(unsigned);
    if (obj === undefined) {
      throw Error("Not a reference to a foreign object, or the object has been freed");
    }
    return obj;
  }

  /** Forgets the object behind `reference`. As with `free`, the null pointer is ignored. */
  free(reference: number): void {
    if (reference === NULL_PTR_ADR) {
      return;
    }
    this.references.delete(this.load(reference));
    this.objects.delete(reference >>> 0);
  }
}
