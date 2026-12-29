/**
 * @file Zig grammar for tree-sitter
 * @author Amaan Qureshi <amaanq12@gmail.com>
 * @license MIT
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

// A note on 0.18.x change to partial ordering and associativity for operators:
// Due to tree-sitter limitations, one cannot represent partial ordering
// One also cannot represent partial associativity
// One also cannot assign multiple precedences to express explicit ambiguity
// Therefore we continue to enforce the previous total ordering and associativity
const PREC = {
  logical_or: 1,
  logical_and: 2,
  comparison: 3,
  bitwise: 4,
  bitshift: 5,
  additive: 6,
  multiplicative: 7,
  unary: 8,
  struct: 9,
  err_union: 10,
  suffix: 11,
};

const builtinTypes = [
  'bool',
  'f16',
  'f32',
  'f64',
  'f80',
  'f128',
  'void',
  'type',
  'anyerror',
  'anyopaque',
  'noreturn',
  'isize',
  'usize',
  'comptime_int',
  'comptime_float',
  'c_char',
  'c_short',
  'c_ushort',
  'c_int',
  'c_uint',
  'c_long',
  'c_ulong',
  'c_longlong',
  'c_ulonglong',
  'c_longdouble',
  /i[1-9][0-9]*/, // i0 was removed as a possible builtin type in 0.17.0
  /u[0-9]+/,
];

export default grammar({
  name: 'zig',

  externals: $ => [$.doc_comment_content, $._error_sentinel],

  conflicts: $ => [
    [$._container_members],
    [$.for_expression],
    [$.while_expression],
    [$.switch_expression],
    [$.primary_expression, $._type_expression],
  ],

  extras: $ => [
    $.comment,
    /\s/,
  ],

  inline: $ => [
    $._field_identifier,
    $.primitive_value,
  ],

  supertypes: $ => [
    $.expression,
    $.primary_expression,
    $.type_expression,
    $.primary_type_expression,
  ],

  word: $ => $._identifier,

  rules: {
    source_file: $ => optional($._container_members),

    _container_members: $ => seq(
      repeat($.container_doc_comment),
      repeat($._container_declaration),
      repeat(seq($.container_field, ',')),
      choice(
        seq($.container_field, optional(',')),
        repeat1($._container_declaration),
      ),
    ),

    _container_declaration: $ => choice(
      $.test_declaration,
      $.comptime_declaration,
      seq(
        repeat($.doc_comment),
        optional('pub'),
        choice(
          $.variable_declaration,
          $.function_declaration,
        ),
      ),
    ),

    test_declaration: $ => seq(
      'test',
      optional(choice($.string, $.identifier)),
      $.block,
    ),

    comptime_declaration: $ => seq(
      'comptime',
      $.block,
    ),

    container_field: $ => seq(
      repeat($.doc_comment),
      choice(
        seq(
          optional('comptime'),
          field('name', choice(
            $._field_identifier,
            alias($.builtin_type, $.field_identifier),
            alias($.primitive_value, $.field_identifier),
          )),
          ':',
          field('type', $._type_expression),
        ),
        field('name', $._type_expression),
      ),
      optional($.byte_alignment),
      optional(seq('=', $._full_expression)),
    ),

    function_declaration: $ => choice(
      // Decl <- (KEYWORD_export / KEYWORD_inline / KEYWORD_noinline)? FnProto (SEMICOLON / Block)
      seq(
        optional(choice(
          'export',
          'inline',
          'noinline',
        )),
        $._function_prototype,
        choice(
          ';',
          field('body', $.block),
        ),
      ),
      // Decl <- KEYWORD_extern STRINGLITERALSINGLE? FnProto SEMICOLON
      seq(
        seq('extern', optional($.string)),
        $._function_prototype,
        ';',
      ),
    ),

    // Decl <- (KEYWORD_export / KEYWORD_extern STRINGLITERALSINGLE?)? KEYWORD_threadlocal? GlobalVarDecl
    variable_declaration: $ => seq(
      optional(choice(
        'export',
        seq('extern', optional($.string)),
      )),
      optional('threadlocal'),
      // GlobalVarDecl <- VarDeclProto (EQUAL Expr)? SEMICOLON
      $._variable_declaration_header,
      optional(seq('=', $._full_expression)),
      ';',
    ),

    // FnProto
    _function_prototype: $ => seq(
      'fn',
      optional(field('name', $.identifier)),
      $.parameters,
      optional($.byte_alignment),
      optional($.address_space),
      optional($.link_section),
      optional($.calling_convention),
      optional('!'),
      field('type', $._type_expression),
    ),

    // VarDeclProto
    _variable_declaration_header: $ => seq(
      choice('const', 'var'),
      $.identifier,
      optional(seq(
        ':',
        field('type', $._type_expression),
      )),
      optional($.byte_alignment),
      optional($.address_space),
      optional($.link_section),
    ),

    calling_convention: $ => seq('callconv', '(', $.expression, ')'),

    // ParamDeclList
    parameters: $ => seq(
      '(',
      optional(seq(
        commaSep1($.parameter),
        optional(choice(',', seq(',', '...'))),
      )),
      ')',
    ),

    parameter: $ => choice(
      seq(
        repeat($.doc_comment),
        optional(choice('noalias', 'comptime')),
        seq(
          field('name', choice(
            $.identifier,
            alias($.builtin_type, $.identifier),
            alias($.primitive_value, $.identifier),
          )),
          ':',
          field('type', choice($._type_expression, 'anytype')),
        ),
      ),
      seq(
        repeat($.doc_comment),
        optional('noalias'),
        choice($._type_expression, 'anytype'),
      ),
    ),

    // *** Block/Statement Level ***

    _block_statement: $ => choice(
      $._statement,
      $.defer_statement,
      $.errdefer_statement,
      seq(
        optional('comptime'),
        alias($.variable_assignment_statement, $.variable_declaration),
      ),
    ),

    defer_statement: $ => seq('defer', $._block_expr_statement),

    errdefer_statement: $ => seq(
      'errdefer',
      // optional($.payload), removed in 0.17.0
      $._block_expr_statement,
    ),

    _statement: $ => choice(
      $.if_statement,
      $._labeled_statement,
      $.nosuspend_statement,
      $.comptime_statement,
      $.suspend_statement,
      seq(
        choice(
          $._full_expression,
          seq(optional('comptime'), $.assignment_expression),
        ),
        ';',
      ),
    ),

    comptime_statement: $ => seq('comptime', $._block_expression),

    nosuspend_statement: $ => seq('nosuspend', $._block_expr_statement),

    suspend_statement: $ => seq('suspend', $._block_expr_statement),

    if_statement: $ => seq(
      $._if_prefix,
      $._conditional_statement_else_payload,
    ),

    // precedence needed to resolve conflict with $.primary_expression
    _labeled_statement: $ => prec(1, seq(
      optional($.block_label),
      choice($.block, $._loop_statement, $.switch_expression),
    )),

    _loop_statement: $ => seq(
      optional('inline'),
      choice($.for_statement, $.while_statement),
    ),

    for_statement: $ => seq(
      $._for_prefix,
      $._conditional_statement,
    ),

    while_statement: $ => seq(
      $._while_prefix,
      $._conditional_statement_else_payload,
    ),

    _conditional_statement: $ => choice(
      seq(
        field('body', $._block_expression),
        optional($._else_clause),
      ),
      seq(
        field('body', choice($.assignment_expression, $.expression)),
        choice(';', $._else_clause),
      ),
    ),

    _conditional_statement_else_payload: $ => choice(
      seq(
        field('body', $._block_expression),
        optional($._else_clause_payload),
      ),
      seq(
        field('body', choice($.assignment_expression, $.expression)),
        choice(';', $._else_clause_payload),
      ),
    ),

    _else_clause: $ => seq(
      'else',
      field('alternative', $._statement),
    ),

    _else_clause_payload: $ => seq(
      'else',
      optional($.payload),
      field('alternative', $._statement),
    ),

    // precedence needed to resolve conflict with $.primary_expression
    _block_expr_statement: $ => prec(1, choice(
      $._block_expression,
      seq(choice($.assignment_expression, $.expression), ';'),
    )),

    // using_namespace was deprecated and then removed in 0.15.1
    // due to the need to remove async and await expressions, it also makes sense to remove this

    // using_namespace_declaration: $ => seq(
    //   'usingnamespace',
    //   $.expression,
    //   ';',
    // ),

    // VarAssignStatement
    // A variable declaration or a destructure whose LHS contains at least one variable declaration
    variable_assignment_statement: $ => seq(
      field('left', seq(
        repeat(prec.right(seq(
          choice($._variable_declaration_header, $.identifier, $.suffix_expression), ','),
        )),
        $._variable_declaration_header,
        repeat(prec.left(seq(
          ',', choice($._variable_declaration_header, $.identifier, $.suffix_expression)),
        )),
      )),
      field('operator', '='),
      field('right', $._full_expression),
      ';',
    ),

    // *** Expression Level ***

    // precedence needed to resolve conflict with $.primary_expression
    _block_expression: $ => prec(1, seq(optional($.block_label), $.block)),

    block: $ => seq('{', repeat($._block_statement), '}'),

    // AssignExpr
    // An assignment or destructure whose LHS are all lvalue expressions (identifier or suffix expression)
    assignment_expression: $ => choice(
      $._simple_assignment_expression,
      $._destructure_assignment_expression,
    ),

    // SingleAssignExpr
    _simple_assignment_expression: $ => seq(
      field('left', choice($.identifier, $.suffix_expression)),
      choice(
        seq(
          field('operator', choice(
            '*=', '*%=', '*|=', '/=', '%=',
            '+=', '+%=', '+|=', '-=', '-%=', '-|=',
            '<<=', '<<|=', '>>=', '&=', '^=', '|=',
          )),
          field('right', $._full_expression),
        ),
        seq(
          field('operator', '='),
          field('right', $._full_expression),
        ),
      ),
    ),

    _destructure_assignment_expression: $ => seq(
      field('left', seq(
        choice($.identifier, $.suffix_expression),
        repeat1(seq(',', choice($.identifier, $.suffix_expression))),
      )),
      field('operator', '='),
      field('right', $._full_expression),
    ),

    expression: $ => choice(
      $.unary_expression,
      $.binary_expression,
      $.try_expression, // special case of unary_expression
      $.catch_expression, // special case of binary expression
      $.primary_expression,
    ),

    _full_expression: $ => choice(
      $.expression,
      $._special_primary_type_expression,
    ),

    unary_expression: $ => prec.left(PREC.unary, seq(
      field('operator', choice('!', '~', '-', '-%', '&')),
      field('argument', choice($.expression, $.builtin_type)),
    )),

    binary_expression: $ => {
      // These are split and named per the change to partial ordering and associativity
      // coming in 0.18.0, but given their 0.17.x and earlier values.
      const left_assoc_table = [
        [PREC.additive, choice('+', '-', '+%', '-%', '+|', '-|', '++')],
        [PREC.multiplicative, choice('*', '*%', '*|', '/', '||')],
      ];

      const non_assoc_table = [
        [PREC.comparison, choice('==', '!=', '<', '<=', '>=', '>')],
        [PREC.bitwise, choice('<<', '<<|', '>>')],
        [PREC.multiplicative, '%'],
      ];

      const alike_assoc_table = [
        [PREC.logical_or, 'or'],
        [PREC.logical_and, 'and'],
        [PREC.bitwise, choice('&', '^', '|', 'orelse')],
      ];

      // @ts-ignore:
      const table = left_assoc_table.concat(alike_assoc_table).concat(non_assoc_table);

      // @ts-ignore:
      return choice(...table.map(([precedence, operator]) => prec.left(precedence, seq(
        field('left', choice($.expression, $.builtin_type)),
        // @ts-ignore:
        field('operator', operator),
        // function prototypes and other special TypeExpr cannot be followed by binary operators
        // so they will only be allowed on the right of binary expressions
        field('right', $._full_expression),
      ))));
    },

    try_expression: $ => prec.left(PREC.unary, seq('try', $.expression)),

    catch_expression: $ => prec.left(PREC.bitwise, seq(
      $.expression,
      'catch',
      optional($.payload),
      $._full_expression,
    )),

    primary_expression: $ => choice(
      $.asm_expression,
      $.if_expression,
      $.break_expression,
      $.comptime_expression,
      $.nosuspend_expression,
      $.continue_expression,
      $.resume_expression,
      $.return_expression,
      $.for_expression,
      $.while_expression,
      $.braced_expression,
      $.type_expression,
      $.block,
    ),

    comptime_expression: $ => seq('comptime', $.expression),

    asm_expression: $ => seq(
      'asm',
      optional('volatile'),
      '(',
      $.expression,
      optional($.asm_output),
      ')',
    ),
    asm_output: $ => seq(':', optionalCommaSep($.asm_output_item), optional($.asm_input)),
    asm_output_item: $ => seq(
      '[',
      $.identifier,
      ']',
      $.string,
      '(',
      choice(seq('->', $._type_expression), $.identifier),
      ')',
    ),
    asm_input: $ => seq(':', optionalCommaSep($.asm_input_item), optional($.asm_clobbers)),
    asm_input_item: $ => seq(
      '[',
      $.identifier,
      ']',
      $.string,
      '(',
      $._full_expression,
      ')',
    ),
    asm_clobbers: $ => seq(':', optionalCommaSep($._full_expression)),

    // async and await expressions were deprecated and then removed in 0.15.1
    // because of this, they are no longer keywords in the language
    // if these are left in, then a function named await() would cause an error

    // async_expression: $ => prec.right(1, seq('async', $.expression)),

    // await_expression: $ => prec.right(1, seq('await', $.expression)),

    nosuspend_expression: $ => seq('nosuspend', $.expression),

    resume_expression: $ => seq('resume', $.expression),

    return_expression: $ => prec.right(seq('return', optional($._full_expression))),

    if_expression: $ => seq(
      $._if_prefix,
      $._conditional_expression_else_payload,
    ),

    break_expression: $ => prec.right(seq(
      'break',
      optional($.break_label),
      optional($._full_expression),
    )),

    continue_expression: $ => prec.right(seq(
      'continue',
      optional($.break_label),
      optional($._full_expression),
    )),

    for_expression: $ => seq(
      optional($.block_label),
      optional('inline'),
      $._for_prefix,
      $._conditional_expression,
    ),

    while_expression: $ => seq(
      optional($.block_label),
      optional('inline'),
      $._while_prefix,
      $._conditional_expression_else_payload,
    ),

    // The following need right associativity and precedence
    // to avoid conflicting with $.assignment_expression
    _conditional_expression: $ => prec.right(1, seq(
      field('body', choice(
        $.expression,
        alias($._simple_assignment_expression, $.assignment_expression),
      )),
      optional($._else_expression),
    )),

    _conditional_expression_else_payload: $ => prec.right(1, seq(
      field('body', choice(
        $.expression,
        alias($._simple_assignment_expression, $.assignment_expression),
      )),
      optional($._else_expression_payload),
    )),

    _else_expression: $ => prec.right(1, seq(
      'else',
      field('alternative', choice(
        $.expression,
        alias($._simple_assignment_expression, $.assignment_expression),
      )),
    )),

    _else_expression_payload: $ => prec.right(1, seq(
      'else',
      optional($.payload),
      field('alternative', choice(
        $.expression,
        alias($._simple_assignment_expression, $.assignment_expression),
      )),
    )),

    // CurlySuffixExpr
    braced_expression: $ => prec.left(PREC.struct, seq(
      $.type_expression,
      $.initializer_list,
    )),

    initializer_list: $ => seq(
      '{',
      choice(
        optionalCommaSep($.field_initializer),
        optionalCommaSep($._full_expression),
      ),
      '}',
    ),

    field_initializer: $ => seq(
      '.',
      $._field_identifier,
      '=',
      $._full_expression,
    ),

    type_expression: $ => choice(
      // Have PrefixTypeOp
      $.nullable_type,
      $.anyframe_type,
      $.slice_type,
      $.pointer_type,
      $.array_type,
      // Do not have PrefixTypeOp
      $.error_union_type,
      $.suffix_expression,
      $.primary_type_expression,
    ),

    _type_expression: $ => choice(
      $.type_expression,
      $._special_primary_type_expression,
    ),

    nullable_type: $ => prec.right(seq(
      '?',
      $._type_expression,
    )),

    anyframe_type: $ => prec.right(seq(
      'anyframe',
      '->',
      $._type_expression,
    )),

    _ptr_modifiers: $ => repeat1(choice(
      $.byte_alignment,
      $.address_space,
      'const',
      'volatile',
      'allowzero',
    )),

    _single_ptr_modifiers: $ => repeat1(choice(
      $.bit_alignment,
      $.address_space,
      'const',
      'volatile',
      'allowzero',
    )),

    slice_type: $ => prec.right(seq(
      '[', optional(seq(':', field('sentinel', $.expression))), ']',
      optional($._ptr_modifiers),
      $._type_expression,
    )),

    pointer_type: $ => choice(
      $._single_pointer_type,
      $._many_pointer_type,
    ),

    _single_pointer_type: $ => prec.right(seq(
      choice('*', '**'),
      optional($._single_ptr_modifiers),
      $._type_expression,
    )),

    _many_pointer_type: $ => prec.right(seq(
      '[', '*', optional(choice('c', seq(':', field('sentinel', $.expression)))), ']',
      optional($._ptr_modifiers),
      $._type_expression,
    )),

    array_type: $ => prec.right(seq(
      '[', $.expression, optional(seq(':', field('sentinel', $.expression))), ']',
      $._type_expression,
    )),

    error_union_type: $ => prec.left(PREC.err_union, seq(
      field('error', choice($.builtin_type, $.suffix_expression, $.primary_type_expression)),
      '!',
      field('ok', $._type_expression),
    )),

    suffix_expression: $ => prec.right(PREC.suffix, seq(
      // where the head is just an identifier and the next node is `(arguments)`
      // this is a non-method function call
      field('head', $.primary_type_expression),
      repeat1(choice(
        field('arguments', $.arguments),
        alias($._index_suffix, $.index_expression),
        alias($._range_suffix, $.range_expression),
        alias($._field_suffix, $.field_expression),
        '.*',
        '.?',
      )),
    )),

    _field_suffix: $ => seq(
      '.',
      $._field_identifier,
    ),

    _index_suffix: $ => seq(
      '[',
      field('index', $.expression),
      optional(seq(':', field('sentinel', $.expression))),
      ']',
    ),

    _range_suffix: $ => seq(
      '[',
      field('left', $.expression),
      '..',
      optional(field('right', $.expression)),
      optional(seq(':', field('sentinel', $.expression))),
      ']',
    ),

    primary_type_expression: $ => choice(
      $.builtin_function,
      $.character,
      $.struct_declaration,
      $.opaque_declaration,
      $.enum_declaration,
      $.union_declaration,
      alias($._field_suffix, $.dot_expression), // DOT IDENTIFIER
      $.anonymous_struct_initializer, // DOT InitList
      $.error_set_declaration,
      $.parenthesized_expression,
      $.labeled_block_expression,
      $.switch_expression,
      $.identifier,
      $.primitive_value,
      $.error_type, // KEYWORD_error DOT IDENTIFIER
      'anyframe',
      'unreachable',
      $.float,
      $.integer,
      $.string,
      $.multiline_string,
    ),

    _special_primary_type_expression: $ => choice(
      $.builtin_type,
      $.if_type_expression,
      $._loop_type_expression,
      $.function_signature,
      $.comptime_type_expression,
      alias($._parenthesized_type_expression, $.parenthesized_expression),
    ),

    function_signature: $ => prec.right($._function_prototype),

    comptime_type_expression: $ => seq('comptime', $._type_expression),

    parenthesized_expression: $ => seq('(', $.expression, ')'),

    _parenthesized_type_expression: $ => seq('(', $._type_expression, ')'),

    anonymous_struct_initializer: $ => seq('.', $.initializer_list),

    error_type: $ => seq('error', '.', $.identifier),

    struct_declaration: $ => seq(
      optional(choice('extern', 'packed', 'bitpack')),
      'struct',
      optional(seq('(', $._full_expression, ')')),
      '{',
      optional($._container_members),
      '}',
    ),

    opaque_declaration: $ => seq(
      optional('extern'),
      'opaque',
      '{',
      optional($._container_members),
      '}',
    ),

    enum_declaration: $ => seq(
      optional('extern'),
      'enum',
      optional(seq('(', $._full_expression, ')')),
      '{',
      optional($._container_members),
      '}',
    ),

    union_declaration: $ => seq(
      optional(choice('extern', 'packed', 'bitpack')),
      'union',
      optional(seq(
        '(',
        choice(
          seq('enum', optional(seq('(', $._full_expression, ')'))),
          $._full_expression,
        ),
        ')',
      )),
      '{',
      optional($._container_members),
      '}',
    ),

    error_set_declaration: $ => seq(
      'error',
      '{',
      optionalCommaSep($.identifier),
      '}',
    ),

    labeled_block_expression: $ => seq($.block_label, $.block),

    _loop_type_expression: $ => choice(
      $.for_type_expression,
      $.while_type_expression,
    ),

    if_type_expression: $ => seq(
      $._if_prefix,
      $._conditional_type_expression_else_payload,
    ),

    for_type_expression: $ => seq(
      optional($.block_label),
      optional('inline'),
      $._for_prefix,
      $._conditional_type_expression,
    ),

    while_type_expression: $ => seq(
      optional($.block_label),
      optional('inline'),
      $._while_prefix,
      $._conditional_type_expression_else_payload,
    ),

    _conditional_type_expression: $ => prec.right(seq(
      field('body', $._type_expression),
      optional($._else_type_expression),
    )),

    _conditional_type_expression_else_payload: $ => prec.right(seq(
      field('body', $._type_expression),
      optional($._else_type_expression_payload),
    )),

    _else_type_expression: $ => seq(
      'else',
      field('alternative', $._type_expression),
    ),

    _else_type_expression_payload: $ => seq(
      'else',
      optional($.payload),
      field('alternative', $._type_expression),
    ),

    switch_expression: $ => seq(
      optional($.block_label),
      'switch',
      '(', $._full_expression, ')',
      '{',
      optionalCommaSep($.switch_case), // SwtichProngList
      '}',
    ),

    // SwitchProng
    switch_case: $ => seq(
      optional('inline'),
      $._switch_case_exp,
      '=>',
      optional(alias($._ptr_index_payload, $.payload)),
      choice(
        $.expression,
        $.builtin_type,
        $.if_type_expression,
        alias($._simple_assignment_expression, $.assignment_expression),
      ),
    ),

    _switch_case_exp: $ => seq(
      choice(
        optionalCommaSep1(
          seq(
            choice($.expression, $.builtin_type),
            optional(seq('...', choice($.expression, $.builtin_type))),
          ),
        ),
        'else',
      ),
    ),

    // *** Helper Grammar ***

    _if_prefix: $ => seq(
      'if',
      '(',
      field('condition', $._full_expression),
      ')',
      optional(alias($._ptr_payload, $.payload)),
    ),

    _for_prefix: $ => seq(
      'for',
      '(',
      optionalCommaSep(seq(
        $.expression,
        optional(seq('..', optional($.expression))),
      )),
      ')',
      alias($._ptr_list_payload, $.payload),
    ),

    _while_prefix: $ => seq(
      'while',
      '(',
      field('condition', $._full_expression),
      ')',
      optional(alias($._ptr_payload, $.payload)),
      // WhileContinueExpr
      optional(seq(':', '(', $.assignment_expression, ')')),
    ),

    payload: $ => seq(
      '|', $.identifier, '|',
    ),

    _ptr_payload: $ => seq(
      '|', optional('*'), $.identifier, '|',
    ),

    _ptr_index_payload: $ => seq(
      '|', optional('*'), $.identifier, optional(seq(',', $.identifier)), '|',
    ),

    _ptr_list_payload: $ => seq(
      '|', optionalCommaSep1(seq(optional('*'), $.identifier)), '|',
    ),

    block_label: $ => prec(-1, seq(
      choice(
        $.identifier,
        alias($.builtin_type, $.identifier),
        alias($.primitive_value, $.identifier),
      ),
      ':',
    )),

    break_label: $ => seq(':', $.identifier),

    address_space: $ => seq('addrspace', '(', $.expression, ')'),

    link_section: $ => seq('linksection', '(', $.expression, ')'),

    byte_alignment: $ => seq('align', '(', $.expression, ')'),

    bit_alignment: $ => seq('align',
      '(', $.expression, optional(seq(':', $.expression, ':', $.expression)), ')',
    ),

    arguments: $ => seq('(', optionalCommaSep($._full_expression), ')'),

    builtin_function: $ => seq($.builtin_identifier, $.arguments),

    // *** Strings and Terminals ***

    string: $ => seq(
      '"',
      repeat(choice(
        alias(token.immediate(prec(1, /[^\\"\n]+/)), $.string_content),
        $.escape_sequence,
      )),
      '"',
    ),

    multiline_string: _ => repeat1(seq('\\\\', /[^\n]*/)),

    escape_sequence: _ => token(prec(1, seq(
      '\\',
      choice(
        /[^xuU]/,
        /\d{2,3}/,
        /x[0-9a-fA-F]{2,}/,
        /u\{[0-9a-fA-F]{1,6}\}/,
      ),
    ))),

    character: $ => seq(
      '\'',
      choice(
        alias(/[^'\n]/, $.character_content),
        $.escape_sequence,
      ),
      '\'',
    ),

    integer: _ => {
      const separator = '_';
      const hex = /[0-9A-Fa-f]/;
      const oct = /[0-7]/;
      const bin = /[0-1]/;
      const decimal = /[0-9]/;
      const hexDigits = seq(repeat1(hex), repeat(seq(separator, repeat1(hex))));
      const octDigits = seq(repeat1(oct), repeat(seq(separator, repeat1(oct))));
      const binDigits = seq(repeat1(bin), repeat(seq(separator, repeat1(bin))));
      const decimalDigits = seq(repeat1(decimal), repeat(seq(separator, repeat1(decimal))));

      return token(choice(
        seq('0x', hexDigits),
        seq('0o', octDigits),
        seq('0b', binDigits),
        decimalDigits,
      ));
    },

    float: _ => {
      const separator = '_';
      const hex = /[0-9A-Fa-f]/;
      const decimal = /[0-9]/;
      const hexDigits = seq(repeat1(hex), repeat(seq(separator, repeat1(hex))));
      const decimalDigits = seq(repeat1(decimal), repeat(seq(separator, repeat1(decimal))));

      return token(choice(
        seq('0x', hexDigits, '.', hexDigits, optional(seq(/[pP][+-]?/, decimalDigits))),
        seq(decimalDigits, '.', decimalDigits, optional(seq(/[eE][+-]?/, decimalDigits))),
        seq('0x', hexDigits, /[pP][+-]?/, decimalDigits),
        seq(decimalDigits, /[eE][+-]?/, decimalDigits),
      ));
    },

    boolean: _ => choice('true', 'false'),

    builtin_type: _ => choice(...builtinTypes),

    builtin_identifier: _ => /@[A-Za-z_][A-Za-z0-9_]*/,

    identifier: $ => choice($._identifier, seq('@', alias($.string, $._string))),
    _identifier: _ => /[A-Za-z_][A-Za-z0-9_]*/,
    _field_identifier: $ => alias($.identifier, $.field_identifier),

    primitive_value: $ => choice('undefined', 'null', $.boolean),

    container_doc_comment: $ => prec(3, seq('//!', $.doc_comment_content)),

    doc_comment: $ => prec(2, seq('///', $.doc_comment_content)),

    comment: _ => choice(
      prec(1, seq('//', /.*/)),
      // `//// ...` looks like a `doc_comment`, but it is not
      prec(4, seq('////', /.*/)),
    ),
  },
});

/**
 * Creates a rule to optionally match one or more of the rules
 * separated by a comma and optionally ending with a comma
 *
 * @param {RuleOrLiteral} rule
 *
 * @returns {ChoiceRule}
 */
function optionalCommaSep(rule) {
  return optional(optionalCommaSep1(rule));
}

/**
 * Creates a rule to match one or more of the rules separated by a comma
 * and optionally ending with a comma
 *
 * @param {RuleOrLiteral} rule
 *
 * @returns {SeqRule}
 */
function optionalCommaSep1(rule) {
  return seq(commaSep1(rule), optional(','));
}

/**
 * Creates a rule to match one or more of the rules separated by a comma
 *
 * @param {RuleOrLiteral} rule
 *
 * @returns {SeqRule}
 */
function commaSep1(rule) {
  return seq(rule, repeat(seq(',', rule)));
}
