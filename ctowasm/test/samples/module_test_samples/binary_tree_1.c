#include <binary_tree>
#include <source_stdlib>

// Builds a tree with two children, then prints 1, 2 and 3.
int main() {
  void *left = make_tree(2, make_empty_tree(), make_empty_tree());
  void *right = make_tree(3, make_empty_tree(), make_empty_tree());
  void *tree = make_tree(1, left, right);

  print_int(entry(tree));
  print_int(entry(left_branch(tree)));
  print_int(entry(right_branch(tree)));

  free_foreign_object(tree);
  free_foreign_object(left);
  free_foreign_object(right);
}
