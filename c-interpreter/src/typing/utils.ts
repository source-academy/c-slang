import {
  ExpressionTypeInfo,
  TranslationUnit,
  DeclarationSpecifier,
  isStorageClassSpecifier,
  isStructSpecifier,
  isTypeSpecifier,
  isTypeQualifier,
  isStaticAssertDeclaration,
} from "./../ast/types";
import {
  Declarator,
  DeclaratorPart,
  Identifier,
  IdentifierDeclaratorPart,
  TypedExpression,
  isIdentifierDeclaratorPart,
} from "../ast/types";
import { evaluateIntegerConstantExpression } from "./constant-expressions";
import {
  constructStructFromSpecifier,
  getTypeInfoFromSpecifiers,
} from "./specifiers";
import {
  ObjectTypeInfo,
  Structure,
  TypeInfo,
  constQualified,
  containsConst,
  isIntegerType,
  unqualified,
  array,
  functionType,
  isArithmeticType,
  isArray,
  isBool,
  isFunctionTypeInfo,
  isIncompleteTypeInfo,
  isObjectTypeInfo,
  isPointer,
  isStructure,
  isVoid,
  pointer,
} from "./types";
import { TypeEnv } from "./env";
import { TypeCheckingError } from "./errors";
import { getErrorMessage } from "../utils";

export const getIdentifierFromDeclarator = (
  d: Declarator,
): Identifier | null => {
  let id: Identifier | null = null;
  for (const p of d) {
    if (isIdentifierDeclaratorPart(p)) {
      if (id) throw "declarator declares multiple identifier";
      id = p.name;
    }
  }
  return id;
};

type DeclaratorWithoutIdentifier = Exclude<
  DeclaratorPart,
  IdentifierDeclaratorPart
>[];

export const constructDerivedTypes = (
  ls: DeclaratorWithoutIdentifier,
  baseType: TypeInfo,
  env: TypeEnv | null,
  inForwardDeclarationScan: boolean = false,
): TypeInfo => {
  const p = ls.pop();
  if (!p) return baseType;
  let t = baseType;

  switch (p.partType) {
    case "array": {
      if (
        isIncompleteTypeInfo(baseType) ||
        (!inForwardDeclarationScan && isStructure(baseType) &&
          !baseType.members.length)
      )
        throw "cannot construct array from incomplete type";
      if (isFunctionTypeInfo(baseType))
        throw "cannot construct array from function type";
      if (p.length !== null && p.length.value <= 0)
        throw "array size must be a positive integer constant";
      t = array(baseType, p.length === null ? null : Number(p.length.value));
      break;
    }
    case "function": {
      // (6.7.5.3.1) A function declarator shall not specify a return type that is a function type or an array type
      if (isFunctionTypeInfo(baseType))
        throw "cannot return function type from function";
      if (isArray(baseType)) throw "cannot return array type from function";
      const paramTypeInfo = p.argTypes.map((i) => {
        const storageClassSpecifiers = i.specifiers.filter(
          isStorageClassSpecifier,
        );
        if (storageClassSpecifiers.length > 0)
          throw "typedef in parameter declaration";
        return constructType(
          i.specifiers,
          i.declarator,
          env,
          inForwardDeclarationScan,
        );
      });
      t = functionType(baseType, paramTypeInfo);
      break;
    }
    case "ptr": {
      t = pointer(baseType);
      if (p.qualifiers.includes("const")) t = constQualified(t);
      break;
    }
  }

  return constructDerivedTypes(ls, t, env, inForwardDeclarationScan);
};

export const constructType = (
  specifiers: DeclarationSpecifier[],
  declarator: Declarator,
  env: TypeEnv | null,
  inForwardDeclarationScan: boolean = false,
): { identifier: Identifier | null; type: TypeInfo } => {
  let specifiedType = getTypeInfoFromSpecifiers(
    specifiers.filter(isTypeSpecifier),
    env,
    inForwardDeclarationScan,
  );
  if (specifiers.some(isTypeQualifier))
    specifiedType = constQualified(specifiedType);
  const identifier = getIdentifierFromDeclarator(declarator);
  const type = constructDerivedTypes(
    declarator.filter(
      (i) => !isIdentifierDeclaratorPart(i),
    ) as DeclaratorWithoutIdentifier,
    specifiedType,
    env,
    inForwardDeclarationScan,
  );
  return { identifier, type };
};

// (6.3.2.1) An lvalue is an expression with an object type or an incomplete type other than void
export const isLvalue = (t: ExpressionTypeInfo): boolean => {
  return (
    (isObjectTypeInfo(t.typeInfo) || isIncompleteTypeInfo(t.typeInfo)) &&
    !isVoid(t.typeInfo) &&
    t.lvalue
  );
};

// (6.3.2.1) A modifiable lvalue is an lvalue that does not have array type, does not have an incomplete type, ...
export const isModifiableLvalue = (t: ExpressionTypeInfo): boolean => {
  return (
    isLvalue(t) &&
    !isArray(t.typeInfo) &&
    !isIncompleteTypeInfo(t.typeInfo) &&
    !containsConst(t.typeInfo)
  );
};

// (6.3.2.3p3) an integer constant expression with the value 0
export const isNullPtrConst = (expr: TypedExpression): boolean => {
  if (!isIntegerType(expr.typeInfo)) return false;
  try {
    return evaluateIntegerConstantExpression(expr).value === BigInt(0);
  } catch {
    // not a constant expression
    return false;
  }
};

export const discardsPointedToConst = (
  targetType: TypeInfo,
  sourceType: TypeInfo,
): boolean =>
  isPointer(targetType) &&
  isPointer(sourceType) &&
  sourceType.referencedType.const === true &&
  !targetType.referencedType.const;

export const checkSimpleAssignmentConstraint = (
  leftType: TypeInfo,
  rightType: TypeInfo,
  rightIsNullPtrConstant: boolean,
): boolean => {
  if (isArithmeticType(leftType) && isArithmeticType(rightType)) return true;
  if (
    isStructure(leftType) &&
    unqualified(leftType).isCompatible(unqualified(rightType))
  )
    return true;
  if (discardsPointedToConst(leftType, rightType)) return false;
  if (
    isPointer(leftType) &&
    isPointer(rightType) &&
    unqualified(leftType.referencedType).isCompatible(
      unqualified(rightType.referencedType),
    )
  )
    return true;
  if (isPointer(leftType) && rightIsNullPtrConstant) return true;
  if (isBool(leftType) && isPointer(rightType)) return true;
  if (
    checkPtrToVoidAssignment(leftType, rightType) ||
    checkPtrToVoidAssignment(rightType, leftType)
  )
    return true;
  return false;
};

// simple assignment constraint check: one is a pointer to an object/incomplete type and the other is ptr to void
export const checkPtrToVoidAssignment = (
  t1: TypeInfo,
  t2: TypeInfo,
): boolean => {
  if (!isPointer(t1) || !isPointer(t2)) return false;
  const r1 = t1.referencedType;
  const r2 = t2.referencedType;
  return (isObjectTypeInfo(r1) || isIncompleteTypeInfo(r1)) && isVoid(r2);
};

export const getMemberTypeInfo = (
  t: Structure,
  identifier: Identifier,
): ObjectTypeInfo => {
  for (const m of t.members) {
    if (m.name === identifier) {
      return t.const ? constQualified(m.type) : m.type;
    }
  }
  throw (
    "member " +
    identifier +
    " does not exist on " +
    (t.isUnion ? "union" : "struct") +
    (t.tag ? " " + t.tag : "")
  );
};

export const getMember = (
  t: Structure,
  identifier: Identifier,
): [number, number, ObjectTypeInfo] => {
  let i = 0;
  for (const m of t.members) {
    if (m.name === identifier) {
      return [i, m.relativeAddress, t.const ? constQualified(m.type) : m.type];
    }
    i++;
  }
  throw (
    "member " +
    identifier +
    " does not exist on " +
    (t.isUnion ? "union" : "struct") +
    (t.tag ? " " + t.tag : "")
  );
};

export const fillInForwardDeclarations = (
  t: TranslationUnit,
  env: TypeEnv,
): void => {
  t.value.filter((i) => !isStaticAssertDeclaration(i)).map((i) =>
    i.specifiers.map((j) => {
      if (!(isTypeSpecifier(j) && isStructSpecifier(j))) return;
      try {
        constructStructFromSpecifier(j, env, true);
      } catch (err) {
        throw new TypeCheckingError(i, getErrorMessage(err));
      }
    }),
  );
};
